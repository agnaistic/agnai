import { Component, createMemo, Match, Show, Switch } from 'solid-js'
import { imageStore } from '/web/store'
import StopCircle from 'lucide-solid/icons/circle-stop'
import { RelativeSpinner } from '/web/shared/Loading'

const styles = { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }

export const ImagePreview: Component<{ messageId?: string }> = (props) => {
  const store = imageStore((s) => ({ preview: s.preview, img: s.imgWaiting }))

  const canShow = createMemo(() => {
    if (!store.preview && !store.img) return false

    if (props.messageId) {
      return props.messageId === store.img?.messageId
    }

    if (!store.preview) return false
    return true
  })

  return (
    <>
      <Switch>
        <Match when={!canShow()}>{null}</Match>

        <Match when={store.preview && !props.messageId}>
          <div class="relative flex justify-center">
            <img src={store.preview?.base64} />
            <Show when={store.preview?.signal}>
              <button
                onClick={() => imageStore.cancelImage()}
                class="bg-500 absolute rounded-2xl p-2 opacity-60"
                style={styles}
              >
                <StopCircle />
              </button>
            </Show>
          </div>
        </Match>

        <Match when={store.preview}>
          <div class="relative">
            <img
              src={store.preview?.base64}
              classList={{ 'max-h-12 sm:max-h-16': !!props.messageId }}
            />
            <Show when={store.preview?.signal}>
              <button
                onClick={() => imageStore.cancelImage()}
                class="absolute rounded-2xl p-2 opacity-60"
                style={styles}
              >
                <StopCircle />
              </button>
            </Show>
          </div>
        </Match>

        <Match when={store.img}>
          <RelativeSpinner speed={store.img?.pos ?? 1} />
        </Match>
      </Switch>
    </>
  )
}
