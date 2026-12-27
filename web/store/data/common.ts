import { getStore } from '../create'
import { toastStore } from '../toasts'
import { ModelFormat, replaceTags } from '/common/presets/templates'
import { AppSchema } from '/common/types'
import { deepClone, findOne, getSubscriptionModelLimits, trimSentence } from '/common/util'
import { getActiveBots, getBotsForChat, getChatPreset } from '/web/pages/Chat/util'
import { getUserPreset } from '/web/shared/adapter'
import { getPresetConnection } from '/common/providers'
import { ChatMessageExt } from '../message'
import { MsgAttachment } from '/srv/adapter/type'
import { isMessageVisible, simplifyPreset } from '/common/prompt'
import { resolveChatPath } from '/common/chat'
import { GenerateOpts } from './bot-generate'
import { isLoggedIn } from '../api'

export type PromptEntities = NonNullable<Awaited<ReturnType<typeof getAuthedPromptEntities>>> & {
  lastMessage?: { msg: string; date: string; id: string; parent?: string }
  props: Record<string, string>
}

export function getInferencePreset(
  settings?: Partial<AppSchema.GenSettings>
): Partial<AppSchema.GenSettings> {
  if (settings) return settings
  const { user } = getStore('user').getState()
  if (!user) {
    toastStore.error(`Could not get user settings. Refresh and try again.`)
    return {}
  }

  const preset = getUserPreset(user?.defaultPreset)
  const fallback = getStore('settings')
    .getState()
    .config.subs.find((s) => s.preset.isDefaultSub)

  return preset || fallback?.preset || {}
}

export function getImagePromptEntities(messageId?: string) {
  const entities = getPromptEntities({ messageId })
  const source = messageId && entities.chat.imageSource ? entities.chat.imageSource : 'settings'

  let presetId = ''

  switch (source) {
    case 'settings': {
      presetId = entities.user.imagePresetId || ''
      break
    }

    case 'last-character': // <-- Is this correct?
    case 'main-character': {
      presetId = entities.char.imagePresetId || ''
      break
    }

    case 'chat': {
      presetId = entities.chat.imagePresetId || ''
      break
    }
  }

  if (!presetId) return { entities, summary: '', preset: entities.settings }

  const imgPreset = entities.user.imagePresets?.find((p) => p._id === presetId)
  const preset = getStore('presets')
    .getState()
    .presets.find((p) => p._id === imgPreset?.summaryPresetId)
  const summary = imgPreset?.summaryPrompt || ''

  return { entities, summary, preset: preset || entities.settings, imgPreset }
}

export function getPromptEntities(opts?: {
  messageId?: string
  characterId?: string
  kind?: GenerateOpts['kind']
}): PromptEntities {
  const promptState = getStore('prompt').getState()

  const props = {
    hint: promptState.hintsEnabled ? promptState.hint : '',
  }

  const entities = getAuthedPromptEntities(opts)

  if (!entities) throw new Error(`Could not collate data for prompting`)

  const conn = getPresetConnection({ ...entities.settings }, entities.user.providers)
  const sub = getPresetSubscription(conn.preset)
  const simple = simplifyPreset(entities.user, conn.preset, sub?.preset)
  entities.settings = simple

  if (opts?.messageId) {
    const index = entities.messages.findLastIndex((m) => m._id === opts.messageId)
    if (index >= 0) {
      entities.messages = entities.messages.slice(0, index + 1)
    }
  }

  const finalEnts = {
    ...entities,
    props,
    lastMessage: getLastUserMessage(entities.messages),
  }

  const replyAs = getReplyAsCharacter(finalEnts, opts)

  const messages = entities.messages.filter((msg) => {
    if (msg.ooc) return false
    if (msg.adapter === 'image') return false

    const visible = isMessageVisible(entities.chat, msg, replyAs?._id || entities.char._id)
    return visible
  })

  return {
    ...entities,
    char: replyAs || entities.char,
    props,
    messages,
    lastMessage: getLastUserMessage(entities.messages),
  }
}

function getReplyAsCharacter(entities: PromptEntities, opts?: Partial<GenerateOpts>) {
  const { details, lastChatId } = getStore('chat').getState()
  const active = details[lastChatId]

  const [secondLastMsg, lastMsg] = entities.messages.slice(-2)
  const lastCharMsg = entities.messages.reduceRight<AppSchema.ChatMessage | void>((prev, curr) => {
    if (prev) return prev
    if (curr.characterId) return curr
  }, undefined)

  const getBot = (id: string) => {
    if (!isLoggedIn() && !id?.startsWith('temp-')) {
      const { characters } = getStore('character').getState()
      const char = characters.list.find((ch) => ch._id === id)
      if (char) return char
    }

    if (id?.startsWith('temp-')) return active.chat.tempCharacters?.[id]!

    const { chatChars } = getStore('character').getState()
    const fullChar = chatChars.map[id]
    if (fullChar) return fullChar

    return entities.chatBots.find((ch) => ch._id === id)!
  }

  switch (opts?.kind) {
    case 'retry': {
      if (opts.messageId) {
        // Case: When regenerating a response that isn't last. Typically when image messages follow the last text message
        const index = entities.messages.findIndex((msg) => msg._id === opts.messageId)
        const replacing = entities.messages[index]

        // Retrying an impersonated message - We'll use the "auto-reply as" or the "main character"
        if (replacing?.userId) {
          return getBot(active.replyAs || active.char._id)
        } else {
          return getBot(replacing.characterId || active.char._id)
        }
      } else if (!lastMsg && secondLastMsg.characterId) {
        // Case: Replacing the first message (i.e. the greeting)
        return getBot(active.replyAs || active.char._id)
      } else if (lastMsg?.characterId && !lastMsg.userId) {
        return getBot(lastMsg.characterId)
      } else {
        // Case: Clicked on a bot response to regenerate
        return getBot(active.replyAs || active.char._id)
      }

      break
    }

    case 'continue': {
      if (!lastCharMsg?.characterId) throw new Error(`Cannot continue user message`)
      return getBot(lastCharMsg?.characterId)
    }

    case 'send':
    case 'send-event:world':
    case 'send-event:character':
    case 'send-event:hidden': {
      // If the chat is a single-user chat, it is always in 'auto-reply' mode
      // Ensure the autoReplyAs parameter is set for single-bot chats
      const isMulti = getActiveBots(active.chat, entities.characters).length > 1
      if (!isMulti) entities.autoReplyAs = entities.char._id

      if (!entities.autoReplyAs) throw new Error(`No character selected to reply with`)
      return getBot(entities.autoReplyAs)
    }

    case 'summary': {
      break
    }

    case 'request': {
      return getBot(opts.characterId!)
    }

    case 'self': {
      if (!entities.impersonating) break
      // We need to switch the user/assistant roles around for the main character and the user
      const assistantId = entities.impersonating._id // To be viewed as: reply as, main character
      // const userId = entities.char._id // To be viewed as: impersonating

      return getBot(assistantId)
    }
  }
}

function getPresetSubscription(gen: Partial<AppSchema.GenSettings> | undefined) {
  if (!gen) return

  // If it's a 'preset (non-provider)' preset, check the `.service` property
  if (!gen.providerId && gen.service !== 'agnaistic') return

  // If it's a modern (provider) preset, check the `.providerId`
  if (gen.providerId && gen.providerId !== 'agnaistic') return

  const subId = gen.providerModels?.agnaistic || gen.registered?.agnaistic?.subscriptionId
  if (!subId) return

  const { subs } = getStore('settings').getState().config
  const sub = subs.find((sub) => sub._id === subId)
  return sub
}

export function replaceUniversalTags(prompt: string, format?: ModelFormat) {
  if (!format) {
    const preset = getInferencePreset()
    format = preset.modelFormat || 'None'
  }

  return replaceTags(prompt, format)
}

function trimMessages(user: AppSchema.User, messages: ChatMessageExt[]) {
  if (!user.ui?.trimSentences) return messages

  return messages.map((msg) => ({ ...msg, msg: trimSentence(msg.msg) }))
}

function getChatAttachments(
  chatId: string,
  messages: AppSchema.ChatMessage[],
  attachments: Record<string, MsgAttachment[]>
) {
  const next: Record<string, MsgAttachment[]> = {}
  const ids = new Set(messages.map((m) => m._id).concat(chatId))

  for (const key in attachments) {
    if (!ids.has(key)) continue
    next[key] = attachments[key]
  }

  return next
}

function getAuthedPromptEntities(opts?: { messageId?: string }) {
  const { details, chatProfiles: members, lastChatId } = getStore('chat').getState()

  const { profile, user } = getStore('user').getState()
  if (!profile || !user) return

  const active = details[lastChatId]
  if (!active) return

  const chat = active.chat
  const char = active.char

  const bookIds = new Set((chat.memoryId || '').split(',').filter((id) => !!id.trim()))
  const books = getStore('memory')
    .getState()
    .books.list.filter((book) => bookIds.has(book._id))

  const { attachments, graph } = getStore('messages').getState()
  const path = resolveChatPath(graph.tree, opts?.messageId || chat.treeLeafId || '')
  const presets = getActivePresets(chat, user)!
  const conn = getPresetConnection(presets.current, user.providers)
  const scenarios = getStore('scenario')
    .getState()
    .scenarios.filter((s) => chat.scenarioIds && chat.scenarioIds.includes(s._id))

  const { impersonating, chatChars } = getStore('character').getState()

  const characters = getBotsForChat(chat, char, chatChars.map)
  const messages = trimMessages(user, path)

  const sub = getPresetSubscription(conn.preset)
  const simple = simplifyPreset(user, conn.preset, sub?.preset)

  return {
    chat,
    char: tryReplaceCharacter(chatChars.map, char)!,
    user,
    profile,
    books,
    messages,
    settings: simple,
    members,
    chatBots: chatChars.list,
    autoReplyAs: active.replyAs,
    characters,
    impersonating: tryReplaceCharacter(chatChars.map, impersonating),
    scenarios,
    attachments: getChatAttachments(chat._id, messages, attachments),
    conn,
    presets: {
      current: presets.current,
      json: presets.json || presets.current,
      summary: presets.summary,
      chargen: presets.chargen,
    },
  }
}

function tryReplaceCharacter(
  map: Record<string, AppSchema.Character>,
  char: AppSchema.Character | undefined
) {
  if (!char) return

  const replacement = map[char._id]
  return replacement || char
}

export function getActivePresets(chat?: AppSchema.Chat, user?: AppSchema.User) {
  if (!chat) {
    const { details, lastChatId } = getStore('chat').getState()
    chat = details[lastChatId]?.chat
  }

  const userState = getStore('user').getState()
  if (!user) {
    user = userState.user!
  }

  if (!chat || !user) {
    const msg = `Cannot retrieve active preset ${!chat ? '[chat]' : ''} ${!user ? '[user]' : ''}`
    toastStore.error(msg)
    throw new Error(msg)
  }

  const { presets: allPresets, templates } = getStore('presets').getState()
  const preset = deepClone(getChatPreset(chat, user, allPresets))

  if (preset.promptTemplateId) {
    const template = templates.find((t) => t._id === preset.promptTemplateId)
    preset.gaslight = template?.template || preset.gaslight
  }

  if (preset.providerId === 'agnaistic' && preset.providerModels?.agnaistic) {
    applySubscriptionAdjustment(preset)
  }

  const json = user.jsonPreset ? findOne(user.jsonPreset, allPresets) : undefined
  const summary = user.summaryPreset ? findOne(user.summaryPreset, allPresets) : undefined
  const chargen = user.chargenPreset ? findOne(user.chargenPreset, allPresets) : undefined

  if (json?.providerId) json.thirdPartyModel = json.providerModels?.[json.providerId]
  if (summary?.providerId) summary.thirdPartyModel = summary.providerModels?.[summary.providerId]
  if (chargen?.providerId) chargen.thirdPartyModel = chargen.providerModels?.[chargen.providerId]

  const presets = { current: preset, json, summary, chargen }
  return presets
}

function applySubscriptionAdjustment(preset: Partial<AppSchema.UserGenPreset>) {
  const { userLevel } = getStore('user').getState()
  const subs = getStore('settings').getState().config.subs

  const modelId = preset.providerModels?.agnaistic || preset.registered?.agnaistic?.subscriptionId
  const sub = subs.find((sub) => sub._id === modelId)?.preset

  if (!sub) return

  const updates: any = {}
  if (sub?.postUserRole) updates.postUserRole = sub.postUserRole

  const reasoningRequired = !!sub?.reasoning?.enabled
  const reasoningRequested = !!preset.reasoning?.enabled && preset.reasoning?.effort !== 'none'
  if (reasoningRequired && !reasoningRequested) {
    updates.reasoning = sub?.reasoning!
  }

  if (sub?.prefill) updates.prefill = sub.prefill
  if (sub?.modelFormat) updates.modelFormat = sub.modelFormat
  if (sub?.skipRoleMerging) updates.skipRoleMerging = sub.skipRoleMerging

  const limits = sub ? getSubscriptionModelLimits(sub, userLevel) : null
  if (limits?.maxContextLength) {
    updates.maxContextLength = Math.min(preset.maxContextLength!, limits.maxContextLength!)
  }

  if (limits?.maxTokens) {
    updates.maxTokens = Math.min(preset.maxTokens!, limits.maxTokens!)
  }

  Object.assign(preset, updates)
}

// async function getGuestPreset(user: AppSchema.User, chat: AppSchema.Chat) {
//   // The server does not store presets for users
//   // Override the `genSettings` property with the locally stored preset data if found
//   const presets = await loadItem('presets')
//   return getChatPreset(chat, user, presets)
// }

function getLastUserMessage(messages: AppSchema.ChatMessage[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (!msg.userId) continue
    return { msg: msg.msg, date: msg.createdAt, id: msg._id, parent: msg.parent }
  }
}
