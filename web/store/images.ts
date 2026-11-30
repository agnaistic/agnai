import { v4 } from 'uuid'
import { imageApi } from './data/image'
import { getAssetUrl, storage } from '../shared/util'
import { getMessageImagePrompt, ImageCacheHook } from '../shared/hooks'
import { ButtonSchema } from '../shared/Button'
import { createStore } from './create'
import { debug } from '/common/debug'
import { toastStore } from './toasts'
import { TickHandler } from 'common/prompt'
import { msgHelpers, msgStore } from './message'
import { subscribe } from './socket'

const log = debug('image-cache')

export type ImageState = {
  showImgSettings: boolean
  preview?: { file: File; base64: string; percent: number; signal?: AbortController }

  imggen: {
    show: boolean
    prompt?: string
    action?: {
      text: string
      handler: (image: string) => void
    }
  }

  showImage?: {
    src: ImageSource
    options: ImageButton[]
    onClose?: () => void
  }

  imgWaiting?: {
    chatId?: string
    messageId?: string
    signal?: AbortController
    pos: number
  }

  captionWaiting?: {
    messageId?: string
    chatId?: string
    started: number
    signal?: AbortController | null
  }
}

export type ImageSource = {
  type: 'collection' | 'url' | 'message'
  messageId?: string
  id: string
  initial?: number
  prompt?: string
}

export type ImageButton = {
  schema: ButtonSchema
  text: string
  onClick: (ents?: { reel: ImageCacheHook; prompt: string }) => void
}

export const imageStore = createStore<ImageState>('image', {
  imggen: { show: false },
  showImgSettings: false,
})(() => {
  return {
    openImageGen: (_, opts?: { prompt?: string; handler?: ImageButton; collectionId?: string }) => {
      return {
        showImage: {
          options: opts?.handler ? [opts.handler] : [],
          src: {
            type: 'collection',
            id: opts?.collectionId || '', // No ID = ephemeral
            initial: 0,
            prompt: opts?.prompt || '',
          },
        },
      }
    },
    closeImageGen: () => {
      return { showImage: undefined }
    },
    imageSettings({ showImgSettings }, next?: boolean) {
      if (next === undefined) {
        return { showImgSettings: !showImgSettings }
      }

      return { showImgSettings: next }
    },
    showImage(_, opts: { src: ImageSource; actions?: ImageButton[]; onClose?: () => void }) {
      return { showImage: { src: opts.src, options: opts.actions || [], onClose: opts.onClose } }
    },
    showMessageImages(prev, opts: { id: string; position?: number }) {
      // if (prev.showImage) return

      return {
        showImage: {
          src: {
            type: 'message',
            id: `message-images-${opts.id}`,
            initial: opts.position,
            messageId: opts.id,
          },
          options: [],
        },
      }
    },
    clearImage() {
      return { showImage: undefined }
    },

    cancelImage({ preview }) {
      if (!preview?.signal) return
      preview.signal.abort()
      return { preview: undefined, imgWaiting: undefined }
    },

    async *generateImagePrompt(
      _,
      opts: {
        chatId: string
        messageId: string
        onSummary?: (summary: string) => void
        onTick?: TickHandler
        question?: string
      }
    ) {
      const signal = new AbortController()

      yield {
        captionWaiting: {
          chatId: opts.chatId,
          messageId: opts.messageId,
          started: Date.now(),
          signal,
        },
      }

      const res = await imageApi.generateImagePrompt({
        onTick: opts.onTick,
        question: opts.question,
        messageId: opts.messageId,
        signal,
      })

      yield { captionWaiting: undefined }
      if (res.result?.response) {
        console.log(`Image Prompt:\n${res.result.response}`)
        opts.onSummary?.(res.result?.response)
        return
      }

      toastStore.error(`Image prompt failed to generate`)
    },

    async *createImage(
      { imgWaiting },
      opts: {
        sourceMsgId?: string
        append?: boolean
        prompt?: string
        onImage?: (image: string) => void
        onError?: (error: string) => void
        onPrompt?: (prompt: string) => void
        onTick?: TickHandler
        recaption?: boolean
      }
    ) {
      const { activeChatId } = msgStore.getState()
      if (imgWaiting) return

      const messageId = opts.sourceMsgId
      if (!messageId) {
        toastStore.warn(`Cannot generate chat image: No message ID available`)
        return
      }

      const summaryPrompt = messageId && !opts.prompt ? getMessageImagePrompt(messageId) : undefined

      const signal = new AbortController()

      yield {
        hordeStatus: undefined,
        imgWaiting: {
          chatId: activeChatId,
          pos: 1,
          messageId,
          signal: signal,
        },
      }

      const res = await imageApi.generateImage(
        {
          messageId,
          chatId: activeChatId,
          prompt: opts.recaption ? '' : opts.prompt || summaryPrompt,
          append: opts.append,
          source: 'summary',
        },
        {
          onTick: opts.onTick,
          onSummary: async (summary) => {
            const { imgWaiting } = imageStore.getState()
            const next = (imgWaiting?.pos || 1) + 1
            imageStore.setState({ imgWaiting: { ...imgWaiting!, pos: next } })

            if (!opts.prompt) {
              await msgStore.editMessageProp(messageId, { imagePrompt: summary })
            }

            opts.onPrompt?.(summary)
          },
        }
      )

      if (res.result?.content) {
        await handleImage({
          chatId: activeChatId,
          image: res.result.content,
          messageId,
          requestId: res.result.requestId,
        })

        opts.onImage?.(res.result.content)
      }

      if (res.error) {
        yield { imgWaiting: undefined }
        console.log('[wait] create-img err')

        if (opts.onError) {
          opts.onError(res.error)
          return
        }

        toastStore.error(`[Image Generation]: ${res.error}`)
      }
    },
  }
})

// const store = lf.createInstance({ name: `agnai-images` })

type ImageMeta = { id?: string; prompt?: string }

export type ImageReel = {
  id: string

  addImage(base64: string, meta?: ImageMeta): Promise<{ ids: string[]; cacheId: string }>
  removeImage(imageId: string): Promise<string[]>
  getImage(imageId: string): Promise<string | undefined>
  getImageIds(): Promise<string[]>
  removeAll(): Promise<string[]>
}

export function createImageCache(collection: string): ImageReel {
  const body: ImageReel = {
    id: collection,
    getImageIds: () => getImageIds(body.id),
    addImage: (base64, id) => addImage(body.id, base64, id),
    getImage: (imageId) => getImage(body.id, imageId),
    removeImage: (imageId) => removeImage(body.id, imageId),
    removeAll: () => removeAll(body.id),
  }

  return body
}

async function getImageIds(collection: string): Promise<string[]> {
  log(`loading %s`, collection.slice(0, 20) + '...')
  const json = (await storage.getItem(`${collection}`)) || JSON.stringify([])

  const ids = JSON.parse(json as string) as string[]
  log(`loaded %s: %s`, collection.slice(0, 20) + '...', ids.length)
  return ids
}

async function addImage(
  collection: string,
  image: string,
  meta?: ImageMeta
): Promise<{ ids: string[]; cacheId: string }> {
  const cacheId = `cache:${meta?.id || v4()}`

  if (!image.startsWith('data:')) {
    image = (await imageApi.getImageData(image)) || image
  }

  await storage.setItem(cacheId, image)
  const ids = await getImageIds(collection).then((images) => images.filter((id) => id !== cacheId))

  ids.push(cacheId)
  const nextIds = await saveImageIds(collection, ids)
  return { ids: nextIds, cacheId: cacheId }
}

async function getImage(collection: string, imageId: string): Promise<string | undefined> {
  if (!imageId) return
  if (imageId.startsWith('cache:')) {
    const image = await storage.getItem(imageId)
    if (image) return image
  }

  const id = imageId.startsWith(`${collection}-`) ? imageId : `${collection}-${imageId}`
  const image = await storage.getItem(id)
  if (!image) return

  return image as string
}

async function removeImage(collection: string, imageId: string): Promise<string[]> {
  if (imageId.startsWith('cache:')) {
    await storage.removeItem(imageId)
  }

  await storage.removeItem(`${collection}-${imageId}`)
  const ids = await getImageIds(collection)
  const next = ids.filter((id) => id !== imageId)
  return saveImageIds(collection, next)
}

async function removeAll(collection: string) {
  const ids = await getImageIds(collection)

  for (const id of ids) {
    await storage.removeItem(`${collection}-${id}`)
  }

  return saveImageIds(collection, [])
}

async function saveImageIds(collection: string, ids: string[]) {
  await storage.setItem(`${collection}`, JSON.stringify(ids))
  log(`saved ${collection.slice(0, 2)}: ${ids.length}`)
  return ids
}

/**
 *
 * @param chatId
 * @param image base64 encoded image or image url
 */
async function handleImage(body: {
  chatId: string
  image: string
  messageId: string
  requestId: string
}) {
  let { chatId, image, messageId, requestId } = body
  if (!messageId) return

  const { msgs, imagesSaved, activeChatId } = msgStore.getState()

  const isImageUrl =
    image?.startsWith('/asset') ||
    image?.startsWith('asset/') ||
    image?.endsWith('png') ||
    image?.endsWith('jpg') ||
    image.endsWith('jpeg')

  if (!imagesSaved && isImageUrl) {
    const base64 = await fetch(getAssetUrl(image))
      .then((res) => res.blob())
      .then(imageApi.getImageData)

    image = base64!
  }

  if (!isImageUrl) {
    image = image?.startsWith('data') ? image : `data:image/png;base64,${image}`
  }

  const cacheId = imagesSaved ? '' : `cache:${requestId}`

  if (cacheId) {
    const prev = await storage.getItem(cacheId)
    if (prev) return
    const imageIds = await msgHelpers.getMessageImages(messageId)

    imageIds.push(cacheId)

    await storage.setItem(cacheId, image)
    await msgHelpers.addMessageImage(messageId, cacheId)
    console.log(`[cache] image cached:`, cacheId)
  }

  const msg = msgs.find((m) => m._id === messageId)
  if (!msg) return

  const extras = (msg.extras || []).slice().concat(cacheId ? cacheId : image)
  msgHelpers.applyGraphUpdates({ updates: [{ _id: messageId, extras }] })

  if (chatId === activeChatId) {
    console.log('[wait] handle-img')
    imageStore.setState({ imgWaiting: undefined })
  }
}

subscribe('image-failed', { chatId: 'string', error: 'string' }, (body) => {
  console.log('[wait] img-failed')
  imageStore.setState({ imgWaiting: undefined })
  toastStore.error(body.error)
})

subscribe(
  'image-generated',
  { chatId: 'string', image: 'string', messageId: 'string?', requestId: 'string' },
  (body) => {
    if (!body.messageId) return
    handleImage({
      chatId: body.chatId,
      image: body.image,
      messageId: body.messageId,
      requestId: body.requestId,
    })
  }
)

/** @TODO Move hordeStatus to responseStore */
subscribe('horde-status', { status: 'any' }, (body) => {
  const waiting = imageStore.getState().imgWaiting

  if (!waiting?.pos) return
  msgStore.setState({ hordeStatus: body.status })
})
