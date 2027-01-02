import { Component, For, Show, createMemo, createSignal } from 'solid-js'
import { AppSchema } from '../../common/types/schema'
import { CharacterAvatar } from './AvatarIcon'
import Star from 'lucide-solid/icons/star'
import Users from 'lucide-solid/icons/users'
import TextInput from './TextInput'
import { chatStore } from '../store'
import { toMap } from './util'
import { Pill } from './Card'
import { isChatPageMemo, useLocalStorage } from './hooks'
import { Toggle } from './Toggle'

export type Option<T extends string = string> = {
  label: string
  value: T
}

const MAX_DISPLAY = 50

const CharacterSelectList: Component<{
  items: AppSchema.Character[]
  emptyLabel?: string
  ignoreActive?: boolean
  onSelect: (item: AppSchema.Character | undefined) => void
  adornment?: Component<{ char: AppSchema.Character }>
}> = (props) => {
  const chats = chatStore((s) => ({ active: s.details[s.lastChatId] }))
  const [_ref, setRef] = createSignal<any>()
  const [search, setSearch] = createSignal('')
  const [noDesc, setNoDesc] = useLocalStorage('impersonate-no-descriptions', false)
  const chatPage = isChatPageMemo()

  const current = createMemo(() => {
    if (!chatPage()) return
    if (!chats.active?.chat || props.ignoreActive) return

    const chars: AppSchema.Character[] = []
    const map = chats.active.chat.characters || {}
    for (const char of props.items) {
      if (char._id in map) {
        chars.push(char)
      }
    }

    for (const char of Object.values(chats.active.chat.tempCharacters || {})) {
      // Ignore 'hidden' temporary characters
      if (char.deletedAt) continue
      if (char.favorite === false) continue
      chars.push(char)
    }

    return { list: chars, map: toMap(chars) }
  })

  const sorted = createMemo(() => {
    return narrow(props.items, search(), noDesc(), current()?.map)
  })

  const onChange = (value: AppSchema.Character | undefined) => {
    props.onSelect(value)
  }

  const assignRef = (ref: any) => {
    setRef(ref)
    ref.focus()
  }

  return (
    <>
      <div class="flex-1 overflow-y-auto">
        <div class="flex flex-col gap-2 p-2">
          <TextInput
            fieldName="__filter"
            placeholder="Type to filter characters..."
            onKeyUp={(e) => setSearch(e.currentTarget.value)}
            ref={assignRef}
          />

          <Toggle
            reverse
            value={noDesc()}
            onChange={(ev) => setNoDesc(ev)}
            helperText={`Don't Search Descriptions`}
          />

          <Show when={props.items.length > MAX_DISPLAY}>
            <div class="flex w-full justify-center">
              <Pill type="orange" small>
                Too many characters to display - Use the search field
              </Pill>
            </div>
          </Show>
          <Show when={props.emptyLabel}>
            <button
              class="bg-700 flex w-full cursor-pointer flex-row items-center justify-between gap-4 rounded-xl px-2 py-1"
              onClick={() => onChange(undefined)}
            >
              <div class="ellipsis flex h-3/4 items-center">
                <div class="mr-4 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--black-700)] sm:h-10 sm:w-10">
                  <Users />
                </div>
                <div class="ellipsis flex w-full flex-col">
                  <div class="font-bold">{props.emptyLabel}</div>
                </div>
              </div>
            </button>
          </Show>
          <Show when={current()?.list?.length}>
            <For each={current()?.list}>
              {(item) => (
                <CharacterSelectItem char={item} onClick={onChange} adornment={props.adornment} />
              )}
            </For>
          </Show>
          <For each={sorted()}>
            {(item) => (
              <CharacterSelectItem char={item} onClick={onChange} adornment={props.adornment} />
            )}
          </For>
        </div>
      </div>
    </>
  )
}

export const CharacterSelectItem: Component<{
  char: AppSchema.Character
  nodesc?: boolean
  onClick: (char: AppSchema.Character) => void
  adornment?: Component<{ char: AppSchema.Character }>
}> = (props) => {
  return (
    <div class="flex w-full max-w-full gap-2">
      <button
        class="bg-700 flex flex-1 cursor-pointer flex-row items-center justify-between gap-4 overflow-auto rounded-xl px-2 py-1"
        onClick={() => props.onClick(props.char)}
      >
        <div class="ellipsis flex items-center gap-4">
          <CharacterAvatar char={props.char} format={{ size: 'sm', corners: 'circle' }} />

          <div class="ellipsis flex w-full flex-col">
            <div class="ellipsis flex justify-start font-bold">{props.char.name}</div>
            <div class="ellipsis text-600" classList={{ hidden: !!props.nodesc }}>
              {props.char.description}
            </div>
          </div>
        </div>
        <div>
          <div class="hidden flex-row items-center justify-center gap-2 sm:flex">
            <Show when={props.char.favorite}>
              <Star class="icon-button fill-[var(--text-900)] text-[var(--text-900)]" />
            </Show>
          </div>
        </div>
      </button>
      <Show when={props.adornment}>
        <div class="flex w-fit min-w-fit items-center">
          {props.adornment!({ char: props.char })}
        </div>
      </Show>
    </div>
  )
}

function wordMatch(char: AppSchema.Character, word: string, noDesc?: boolean) {
  if (char.name.toLowerCase().includes(word)) return true
  if (!noDesc && char.description && char.description.toLowerCase().includes(word)) return true

  return false
}

export default CharacterSelectList

function narrow(
  chars: AppSchema.Character[],
  search: string,
  noDesc: boolean,
  exclude: Record<string, AppSchema.Character> | undefined
) {
  const words = search
    .trim()
    .toLowerCase()
    .split(' ')
    .filter((w) => !!w)

  return chars
    .slice()
    .filter((i) => {
      if (exclude && i._id in exclude) return false
      if (!words.length) return true
      for (let word of words) {
        return wordMatch(i, word, noDesc)
      }
    })
    .sort(faveSort)
    .slice(0, MAX_DISPLAY)
}

function faveSort(a: AppSchema.Character, b: AppSchema.Character) {
  return +!!b.favorite - +!!a.favorite || a.name.localeCompare(b.name)
}
