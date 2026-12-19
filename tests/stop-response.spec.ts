import { stopResponse } from '../common/util'
import { expect } from 'chai'

describe('stopResponse', () => {
  it('returns an empty string when a stop sequence is at the very start', () => {
    const result = stopResponse({ text: '\nUser: hello', author: 'Bot', stops: ['\nUser:'] })
    expect(result).to.eq('')
  })

  it('trims everything from the earliest stop sequence', () => {
    const result = stopResponse({
      text: 'hi there\nUser: hello',
      author: 'Bot',
      stops: ['\nUser:'],
    })
    expect(result).to.eq('hi there')
  })

  it('returns the text unchanged when no stop sequence matches', () => {
    const result = stopResponse({ text: 'hi there', author: 'Bot', stops: ['\nUser:'] })
    expect(result).to.eq('hi there')
  })

  it('ignores empty stop sequences', () => {
    const result = stopResponse({ text: 'hi there', author: 'Bot', stops: [''] })
    expect(result).to.eq('hi there')
  })
})
