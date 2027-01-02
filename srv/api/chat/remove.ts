import { assertValid } from '/common/valid'
import { store } from '../../db'
import { errors, handle } from '../wrap'
import { sendMany } from '../ws'
import { getDeletionChanges, toQuickGraph } from '/common/chat'
import { db, transact } from '/srv/db/client'

export const deleteMessagesV2 = handle(async ({ body, params, userId }) => {
  const chatId = params.id
  assertValid({ ids: ['string'], leafId: 'string', soft: 'boolean?' }, body)

  const { chat, messages } = await store.chats.getChatGraph(chatId)
  if (!chat) {
    throw errors.NotFound
  }

  if (chat.userId !== userId) {
    throw errors.Forbidden
  }

  const graph = toQuickGraph(messages, body.leafId)
  const messageIds = body.ids.filter((id) => !!graph.tree[id])
  const edges = getDeletionChanges(graph, messageIds)

  // for (const id of body.ids) {
  //   const msg = graph.tree[id]

  //   if (!msg) {
  //     throw new StatusError(`Bad delete request: Message ID not found`, 400)
  //   }
  // }

  if (!body.soft) {
    // No parents get updated in a 'tail' delete
    await transact(async () => {
      if (edges.nextLeafId !== undefined) {
        await store.chats.update(chatId, { treeLeafId: edges.nextLeafId })
      }

      // We only need to update the parents in a 'middle' delete:
      // target-tail.children[].parent = target-head.parent
      // i.e., the 'parents of the immediate descendants' of the 'tail' of the deletes becomes the parent of the 'head' of the deletes
      if (edges.parents) {
        await db('chat-message').updateMany(
          { _id: { $in: edges.parents.ids } },
          { $set: { parent: edges.parents.parentId } }
        )
      }

      await store.msgs.deleteMessages(body.ids)
    })
  }

  const members = [chat.userId].concat(chat.memberIds || [])
  sendMany(members, { type: 'messages-deleted-v2', updates: edges.updates, deletes: messageIds })

  return edges.updates
})

export const deleteChat = handle(async ({ params, userId }) => {
  const chat = await store.chats.getChatOnly(params.id)
  if (!chat) {
    throw errors.NotFound
  }

  // Allow users to remove themselves from the chat using 'chat deletion'
  if (chat.userId !== userId && chat.memberIds.includes(userId)) {
    sendMany([userId, ...chat.memberIds, chat.userId], {
      type: 'member-removed',
      chatId: params.id,
      memberId: userId,
    })
    await store.invites.removeMember(params.id, userId, userId)
    return
  }

  if (chat.userId !== userId) {
    throw errors.Forbidden
  }

  await store.chats.deleteChat(params.id)
  sendMany(chat.memberIds.concat(chat.userId), { type: 'chat-deleted', chatId: params.id })
  return { success: true }
})
