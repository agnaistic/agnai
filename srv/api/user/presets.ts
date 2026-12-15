import { assertValid } from '/common/valid'
import { defaultPresets, getFallbackPreset, presetValidator } from '../../../common/presets'
import { store } from '../../db'
import { StatusError, handle } from '../wrap'
import { AIAdapter } from '../../../common/adapters'
import { AppSchema } from '/common/types'
import { toSamplerOrder } from '/common/sampler-order'
import { decryptText } from '/srv/db/util'
import { getThirdPartyModels } from '/common/requests/util'
import { isDefaultPreset } from '/common/default-preset'
import { deepClone } from '/common/util'

const createPreset = {
  ...presetValidator,
  chatId: 'string?',
} as const

export const getUserPresets = handle(async ({ userId }) => {
  const [presets, templates] = await Promise.all([
    store.presets.getUserPresets(userId!),
    store.presets.getUserTemplates(userId),
  ])
  return { presets, templates }
})

export const testConnectionUrl = handle(async ({ body, userId, authed }) => {
  assertValid({ providerId: 'string?', url: 'string', key: 'string?' }, body)

  if (!body.key && body.providerId) {
    const provider = authed?.providers?.find((p) => p._id === body.providerId)

    if (provider?.key) {
      body.key = decryptText(provider.key || '', true)
    }
  }

  const models = await getThirdPartyModels({ url: body.url, key: body.key })
  if (models) {
    return { url: models.url, success: true }
  }

  return { success: false, url: '' }
})

export const getThirdPartyPresetModels = handle(async ({ userId, body, authed, user }) => {
  assertValid(
    {
      id: 'string?',
      providerId: 'string?',
      key: 'string?',
      url: 'string',
    },
    body
  )

  if (!body.url) {
    throw new StatusError(`Third Party URL not provided`, 400)
  }

  const provider = body.providerId
    ? authed?.providers?.find((p) => p._id === body.providerId)
    : undefined

  if (provider) {
    const decrypted = decryptText(provider.key, true)
    body.key = decrypted
  }

  // Guests or new presets
  if ((!body.id || body.id === 'new') && body.url) {
    const models = await getThirdPartyModels({ url: body.url, key: body.key, provider })
    return models?.data ? models : { data: [] }
  }

  if (!body.id) {
    throw new StatusError(`Preset ID not provided`, 400)
  }

  const preset = await store.presets.getUserPresetInternal(body.id)
  if (!preset) {
    throw new StatusError(`Preset not found`, 404)
  }

  if (preset.userId !== userId && !user?.admin) {
    throw new StatusError(`Invalid preset ID`, 403)
  }

  const key = preset.thirdPartyKey ? decryptText(preset.thirdPartyKey, true) : ''
  const models = await getThirdPartyModels({ url: body.url, key: body.key || key, provider })
  return models?.data ? models : { data: [] }
})

export const getUserPreset = handle(async ({ userId, params, user }) => {
  const preset = await store.presets.getSafeUserPreset(params.id, userId)

  if (!preset) {
    throw new StatusError('Preset not found', 404)
  }

  if (preset.userId !== userId && !user?.admin) {
    throw new StatusError('Preset not found', 404)
  }

  return preset
})

export const getChatPreset = handle(async ({ userId, params, user }) => {
  const chat = await store.chats.getChatOnly(params.id)
  if (!chat) {
    throw new StatusError(`Preset not found (Invalid chat id)`, 404)
  }

  if (!chat.genPreset) {
    return getFallbackPreset('agnaistic')
  }

  if (isDefaultPreset(chat.genPreset)) {
    const copy = deepClone(defaultPresets[chat.genPreset])
    return copy
  }

  const preset = await store.presets.getSafeUserPreset(chat.genPreset, userId)
  if (!preset) {
    const fallback = getFallbackPreset('agnaistic')
    return fallback
  }

  if (userId === preset.userId || user?.admin) {
    return preset
  }

  const members = await store.chats.getActiveMembers(params.id)
  if (!members.includes(userId)) {
    throw new StatusError(`Preset not found: Not allowed`, 402)
  }

  return preset
})

export const getBasePresets = handle(async () => {
  return { presets: defaultPresets }
})

export const createUserPreset = handle(async ({ userId, body, authed }) => {
  assertValid(createPreset, body, true)
  const service = body.service as AIAdapter

  if (body.novelModelOverride) {
    body.novelModel = body.novelModelOverride
    delete body.novelModelOverride
  }

  if (body.chatId) {
    delete body.chatId
  }

  const samplers = toSamplerOrder(body.service, body.order, body.disabledSamplers)
  const preset = {
    ...body,
    service,
    userId,
    order: samplers?.order,
    disabledSamplers: samplers?.disabled,
  }

  const newPreset = await store.presets.createUserPreset(userId!, preset)
  if (body.chatId) {
    await store.chats.update(body.chatId, { genPreset: newPreset._id })
  }

  if (authed && !authed.defaultPreset) {
    await store.users.updateUser(userId, { defaultPreset: newPreset._id })
  }

  return newPreset
})

export const updateUserPreset = handle(async ({ params, body, userId }) => {
  if (!body.thirdPartyFormat?.trim()) {
    delete body.thirdPartyFormat
  }

  if (!params.id) {
    throw new StatusError('Invalid preset ID - Contact support to investigate', 400)
  }

  assertValid(presetValidator, body, true)

  if (body.novelModelOverride) {
    body.novelModel = body.novelModelOverride
    delete body.novelModelOverride
  }

  const { order, disabledSamplers, ...rest } = body

  const update: Partial<AppSchema.UserGenPreset> = { ...rest }
  if (update._id) {
    delete update._id
  }

  if (order) {
    const samplers = toSamplerOrder(body.service, order, disabledSamplers)
    if (samplers) {
      update.order = samplers.order
      update.disabledSamplers = samplers.disabled
    }
  }

  const preset = await store.presets.updateUserPreset(userId!, params.id, body)
  return preset
})

export const deleteUserPreset = handle(async ({ params }) => {
  await store.presets.deleteUserPreset(params.id)

  return { success: true }
})

export const createTemplate = handle(async ({ body, userId }) => {
  assertValid({ name: 'string', template: 'string', presetId: 'string?' }, body)
  const template = await store.presets.createTemplate(userId, {
    name: body.name || '',
    template: body.template,
  })

  if (body.presetId) {
    await store.presets.updateUserPreset(userId, body.presetId, { promptTemplateId: template._id })
  }

  return template
})

export const updateTemplate = handle(async ({ body, userId, params }) => {
  assertValid({ name: 'string', template: 'string', presetId: 'string?' }, body)
  await store.presets.updateTemplate(userId, params.id, {
    name: body.name,
    template: body.template,
  })

  if (body.presetId) {
    await store.presets.updateUserPreset(userId, body.presetId, { promptTemplateId: params.id })
  }

  const next = await store.presets.getTemplate(params.id)
  return next
})

export const deleteTemplate = handle(async ({ userId, params }) => {
  await store.presets.deleteTemplate(userId, params.id)
  return { success: true }
})

export const getPromptTemplates = handle(async ({ userId }) => {
  const templates = await store.presets.getUserTemplates(userId)
  return { templates }
})

export const deleteUserPresetKey = handle(async ({ userId, params }) => {
  const preset = await store.presets.deleteUserPresetKey(userId, params.id)
  if (!preset) {
    throw new StatusError('Preset not found', 404)
  }
  return preset
})
