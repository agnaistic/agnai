import { stopResponse } from '../common/util'
import { expect } from 'chai'

describe('stopResponse', () => {
  it('returns an empty string when a stop sequence is at the start', () => {
    const actual = stopResponse({
      text: 'User: hello there',
      author: 'Bot',
      stops: ['User:'],
    })
    expect(actual).to.eq('')
  })

  it('trims at the earliest stop sequence', () => {
    const actual = stopResponse({
      text: 'Hello. System: note User: hi',
      author: 'Bot',
      stops: ['User:', 'System:'],
    })
    expect(actual).to.eq('Hello. ')
  })

  it('returns the full text when no stop sequence is present', () => {
    const actual = stopResponse({
      text: 'Hello world',
      author: 'Bot',
      stops: ['User:'],
    })
    expect(actual).to.eq('Hello world')
  })

  it('ignores empty stop sequences', () => {
    const actual = stopResponse({
      text: 'Hello world',
      author: 'Bot',
      stops: [''],
    })
    expect(actual).to.eq('Hello world')
  })
})
