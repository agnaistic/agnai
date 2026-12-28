import './init'
import { expect } from 'chai'
import { createServer, Server } from 'http'
import { AddressInfo } from 'net'
import { getPresetConnection } from '/common/providers'
import { handleOAI } from '../srv/adapter/openai'

describe('TrustedRouter provider', () => {
  let server: Server
  let url = ''
  let requests: Array<{ path?: string; headers: any; body: any }> = []

  before((done) => {
    server = createServer((req, res) => {
      let data = ''
      req.on('data', (chunk) => (data += chunk))
      req.on('end', () => {
        requests.push({ path: req.url, headers: req.headers, body: JSON.parse(data) })
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Hi' } }] }))
      })
    }).listen(0, '127.0.0.1', () => {
      url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
      done()
    })
  })

  beforeEach(() => {
    requests = []
  })

  after((done) => {
    server.close(done)
  })

  it('will connect with its own url, format and key', () => {
    const providers: any[] = [
      { _id: 'or', name: 'OR', provider: 'known-openrouter', key: 'or-key' },
      { _id: 'tr', name: 'TR', provider: 'known-trustedrouter', key: 'tr-key' },
    ]
    const conn = getPresetConnection({ providerId: 'tr' }, providers)

    expect(conn.url).to.equal('https://api.trustedrouter.com/v1')
    expect(conn.format).to.equal('openai-chatv2')
    expect(conn.key).to.equal('tr-key')
    expect(conn.detail?.name).to.equal('TrustedRouter')
  })

  const send = async (provider: string, reasoning: any) => {
    const messages = [{ role: 'user', content: 'Hello' }]
    const gen = {
      providerId: 'id',
      thirdPartyUrl: url,
      thirdPartyFormat: 'openai-chatv2',
      thirdPartyModel: 'openai/gpt-6-luna',
      streamResponse: false,
      reasoning,
    }
    const log = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
    const stream = handleOAI({
      user: { _id: 'user' },
      gen,
      conn: { provider: { provider } },
      messages,
      log,
      signal: new AbortController(),
      guest: 'guest',
      kind: 'send',
      isThirdParty: true,
      prompt: '',
    } as any)
    for await (const _ of stream) {
    }
    return requests[0]
  }

  it('will send the reasoning effort as reasoning_effort', async () => {
    const { path, headers, body } = await send('known-trustedrouter', {
      enabled: true,
      effort: 'high',
    })
    expect(path).to.equal('/v1/chat/completions')
    expect(headers['x-title']).to.equal('Agnai.Chat')
    expect(body.reasoning_effort).to.equal('high')
    expect(body).not.to.have.property('reasoning')
  })

  it('will leave the effort out when it is off or a token budget', async () => {
    const off = await send('known-trustedrouter', { enabled: false, effort: 'high' })
    expect(off.body).not.to.have.any.keys('reasoning', 'reasoning_effort')

    requests = []
    const budget = await send('known-trustedrouter', {
      enabled: true,
      effort: 'custom',
      maxTokens: 1000,
    })
    expect(budget.body).not.to.have.any.keys('reasoning', 'reasoning_effort')
  })

  it('will not change the reasoning payload of other providers', async () => {
    const { body } = await send('known-orcarouter', { enabled: true, effort: 'high' })
    expect(body.reasoning).to.deep.equal({ exclude: false, effort: 'high' })
  })
})
