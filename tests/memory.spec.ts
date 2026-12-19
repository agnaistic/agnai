import { expect } from 'chai'
import { buildMemoryPrompt } from '../common/memory'

function entry(keywords: string[], text: string) {
  return {
    name: text,
    entry: text,
    keywords,
    priority: 1,
    weight: 1,
    enabled: true,
  }
}

async function promptFor(keywords: string[], lines: string[]) {
  return buildMemoryPrompt({
    user: {} as any,
    chat: { userId: 'user-1' } as any,
    char: { name: 'Bot' } as any,
    settings: { memoryDepth: 10, memoryContextLimit: 500 } as any,
    books: [{ entries: [entry(keywords, 'The dragon sleeps under the hill.')] }] as any,
    lines,
    members: [{ userId: 'user-1', handle: 'You' }] as any,
  })
}

describe('buildMemoryPrompt keywords', () => {
  it('does not trigger on a blank keyword', async () => {
    const prompt = await promptFor([''], ['A quiet cafe scene.'])
    expect(prompt).to.eq('')
  })

  it('does not trigger on a keyword that is only stripped characters', async () => {
    const prompt = await promptFor(['_'], ['A quiet cafe scene.'])
    expect(prompt).to.eq('')
  })

  it('still triggers on a real keyword next to a blank one', async () => {
    const prompt = await promptFor(['dragon', ''], ['I saw a dragon today.'])
    expect(prompt).to.eq('The dragon sleeps under the hill.')
  })

  it('does not trigger when the real keyword is absent', async () => {
    const prompt = await promptFor(['dragon', ''], ['A quiet cafe scene.'])
    expect(prompt).to.eq('')
  })
})
