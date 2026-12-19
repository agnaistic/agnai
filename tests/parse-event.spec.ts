import { parseEvent } from '../common/util'
import { expect } from 'chai'

describe('parseEvent', () => {
  it('parses a single data line', () => {
    const event = parseEvent('event: message\ndata: {"a":1}')
    expect(event.event).to.eq('message')
    expect(event.data).to.eq('{"a":1}')
  })

  it('joins multiple data lines with newlines', () => {
    const event = parseEvent('data: {"a":\ndata: 1}')
    expect(event.data).to.eq('{"a":\n1}')
    expect(JSON.parse(event.data)).to.deep.eq({ a: 1 })
  })

  it('ignores comment lines', () => {
    const event = parseEvent(': ping\ndata: hello')
    expect(event).to.deep.eq({ data: 'hello' })
  })

  it('removes only one leading space from data', () => {
    const event = parseEvent('data:  hello ')
    expect(event.data).to.eq(' hello ')
  })
})
