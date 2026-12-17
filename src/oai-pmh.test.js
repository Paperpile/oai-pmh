const nock = require('nock')

const { nockFixtures } = require('../test/nock')

const { OaiPmhError } = require('./errors')
const { OaiPmh } = require('./oai-pmh')
const { parseOaiPmhXml } = require('./oai-pmh-xml')

const arxivBaseUrl = 'http://export.arxiv.org/oai2'
const exlibrisBaseUrl = 'http://bibsys-network.alma.exlibrisgroup.com/view/oai/47BIBSYS_NETWORK/request'
const gulbenkianBaseUrl = 'http://arca.igc.gulbenkian.pt/oaiextended/request'

const record = {
  header: {
    identifier: 'oai:arXiv.org:1412.8544',
    datestamp: '2015-01-03',
    setSpec: 'cs'
  },
  metadata: {
    arXiv: {
      created: '2014-12-29',
      id: '1412.8544'
    }
  }
}

describe('OaiPmh', () => {
  // set up nock, nock, nock'in on heaven's door
  const nockFixture = nockFixtures()
  beforeEach(nockFixture.beforeEach)
  afterEach(nockFixture.afterEach)

  describe('getRecord()', () => {
    it('should get a record', async () => {
      const oaiPmh = new OaiPmh(arxivBaseUrl)
      const res = await oaiPmh.getRecord('oai:arXiv.org:1412.8544', 'arXiv')
      res.should.containDeep(record)
    })

    it('should single decode entities', async () => {
      const oaiPmh = new OaiPmh(arxivBaseUrl)
      const res = await oaiPmh.getRecord('oai:arXiv.org:1412.8544', 'arXiv')
      // Simple verification of entity processing: '&amp;' becomes '&', but
      // &amp;amp; becomes '&amp;' (to make sure we're not double-decoding).
      res.header.identifier.should.match(/& &amp; < >/)
    })
  })

  describe('identify()', () => {
    it('should identify arxiv', async () => {
      const oaiPmh = new OaiPmh(arxivBaseUrl)
      const res = await oaiPmh.identify()
      res.should.containDeep({
        repositoryName: 'arXiv',
        baseURL: 'http://export.arxiv.org/oai2',
        protocolVersion: '2.0',
        adminEmail: 'help@arxiv.org',
        earliestDatestamp: '2007-05-23',
        deletedRecord: 'persistent',
        granularity: 'YYYY-MM-DD'
      })
    })
  })

  describe('listIdentifiers()', function () {
    // the first request to arxiv always fails with 503 and a
    // "retry after 20 seconds" message (which is OAI-PMH-compliant)
    this.timeout(90000)

    it('should list identifiers from arxiv', async () => {
      const oaiPmh = new OaiPmh(arxivBaseUrl)
      const options = {
        metadataPrefix: 'arXiv',
        from: '2009-01-01',
        until: '2009-01-02'
      }
      const res = []
      for await (const identifier of oaiPmh.listIdentifiers(options)) {
        res.push(identifier)
      }
      res.should.containDeep([{
        identifier: 'oai:arXiv.org:0807.0148',
        datestamp: '2009-01-01',
        setSpec: 'physics:hep-ex'
      }])
      res.should.have.length(86)
    })

    it('should list identifiers with resumption token from exlibris', async () => {
      const oaiPmh = new OaiPmh(exlibrisBaseUrl)
      const options = {
        metadataPrefix: 'marc21',
        set: 'oai_komplett',
        from: '2017-01-01',
        until: '2017-01-03'
      }
      const res = []
      for await (const identifier of oaiPmh.listIdentifiers(options)) {
        res.push(identifier)
      }
      res.should.containDeep([{
        identifier: 'oai:urm_publish:999919908001402201',
        datestamp: '2017-01-02T14:54:37Z',
        setSpec: 'oai_komplett'
      }])
      res.should.have.length(110)
    })

    it('should list identifiers with resumption token from gulbenkian', async () => {
      const oaiPmh = new OaiPmh(gulbenkianBaseUrl)
      const options = {
        metadataPrefix: 'oai_dc',
        from: '2016-01-01',
        until: '2017-01-01'
      }
      const res = []
      for await (const identifier of oaiPmh.listIdentifiers(options)) {
        res.push(identifier)
      }
      res.should.containDeep([{
        identifier: 'oai:arca.igc.gulbenkian.pt:10400.7/724',
        datestamp: '2016-12-01T03:00:19Z',
        setSpec: ['com_10400.7_266', 'col_10400.7_268']
      }])
      res.should.have.length(154)
    })
  })

  describe('listMetadataFormats()', () => {
    const metadataFormats = [
      {
        metadataPrefix: 'oai_dc',
        schema: 'http://www.openarchives.org/OAI/2.0/oai_dc.xsd',
        metadataNamespace: 'http://www.openarchives.org/OAI/2.0/oai_dc/'
      },
      {
        metadataPrefix: 'arXiv',
        schema: 'http://arxiv.org/OAI/arXiv.xsd',
        metadataNamespace: 'http://arxiv.org/OAI/arXiv/'
      }
    ]

    it('should list metadata formats for arxiv', async () => {
      const oaiPmh = new OaiPmh(arxivBaseUrl)
      const res = await oaiPmh.listMetadataFormats()
      res.should.containDeep(metadataFormats)
    })

    it('should list metadata formats for arxiv id 1208.0264', async () => {
      const oaiPmh = new OaiPmh(arxivBaseUrl)
      const res = await oaiPmh.listMetadataFormats({
        identifier: 'oai:arXiv.org:1208.0264'
      })
      res.should.containDeep(metadataFormats)
    })

    it('should fail for non-existent arxiv id lolcat', async () => {
      const oaiPmh = new OaiPmh(arxivBaseUrl)
      await oaiPmh.listMetadataFormats({
        identifier: 'oai:arXiv.org:lolcat'
      }).should.be.rejectedWith(OaiPmhError)
    })
  })

  describe('listRecords()', function () {
    // the first request to arxiv always fails with 503 and a
    // "retry after 20 seconds" message (which is OAI-PMH-compliant)
    this.timeout(30000)

    it('should list identifiers from arxiv', async () => {
      const oaiPmh = new OaiPmh(arxivBaseUrl)
      const options = {
        metadataPrefix: 'arXiv',
        from: '2015-01-01',
        until: '2015-01-03'
      }
      const res = []
      for await (const record of oaiPmh.listRecords(options)) {
        res.push(record)
      }
      res.should.containDeep([record])
      res.should.have.length(2)
    })
  })

  describe('listSets()', () => {
    it('should list arxiv sets', async () => {
      const oaiPmh = new OaiPmh(arxivBaseUrl)
      const res = []
      for await (const set of oaiPmh.listSets()) {
        res.push(set)
      }
      res.should.containDeep([
        { setSpec: 'cs', setName: 'Computer Science' },
        { setSpec: 'math', setName: 'Mathematics' },
        { setSpec: 'physics', setName: 'Physics' },
        { setSpec: 'physics:astro-ph', setName: 'Astrophysics' },
        { setSpec: 'q-bio', setName: 'Quantitative Biology' },
        { setSpec: 'q-fin', setName: 'Quantitative Finance' },
        { setSpec: 'stat', setName: 'Statistics' }
      ])
    })
  })
})

describe('OaiPmh with stubbed responses', () => {
  const host = 'http://oai.example.org'
  const baseUrl = `${host}/oai`

  const oaiXml = (content) => [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/">',
    '<responseDate>2020-01-01T00:00:00Z</responseDate>',
    content,
    '</OAI-PMH>'
  ].join('\n')

  const recordXml = (identifier) =>
    `<record><header><identifier>${identifier}</identifier></header></record>`

  const stubResponse = (query, status, body, headers) =>
    nock(host).get('/oai').query(query).reply(status, body, headers)

  const stubRecord = (content) =>
    stubResponse(true, 200, oaiXml(`<GetRecord><record>${content}</record></GetRecord>`))

  const getRecord = () => new OaiPmh(baseUrl).getRecord('id1', 'oai_dc')

  const listRecordIdentifiers = async (options) => {
    const identifiers = []
    for await (const record of new OaiPmh(baseUrl).listRecords(options)) {
      identifiers.push(record.header.identifier)
    }
    return identifiers
  }

  before(() => nock.disableNetConnect())
  after(() => nock.enableNetConnect())
  afterEach(() => nock.cleanAll())

  describe('parsed records', () => {
    it('should keep attributes next to the child elements', async () => {
      stubRecord('<header status="deleted"><identifier>id1</identifier></header>')
      const record = await getRecord()
      record.header.should.eql({ identifier: 'id1', status: 'deleted' })
    })

    it('should put the text of an element with attributes under "_"', async () => {
      stubRecord('<metadata><title lang="en">Some title</title></metadata>')
      const record = await getRecord()
      record.metadata.title.should.eql({ _: 'Some title', lang: 'en' })
    })

    it('should keep namespace prefixes', async () => {
      stubRecord('<metadata><oai_dc:dc><dc:title>Some title</dc:title></oai_dc:dc></metadata>')
      const record = await getRecord()
      record.metadata.should.eql({ 'oai_dc:dc': { 'dc:title': 'Some title' } })
    })

    it('should keep values that look like numbers as strings', async () => {
      stubRecord('<metadata><id>0704.0001</id><version>007</version></metadata>')
      const record = await getRecord()
      record.metadata.should.eql({ id: '0704.0001', version: '007' })
    })

    it('should return CDATA content as text', async () => {
      stubRecord('<metadata><title><![CDATA[a <b> & c]]></title></metadata>')
      const record = await getRecord()
      record.metadata.title.should.equal('a <b> & c')
    })

    it('should trim whitespace around values', async () => {
      stubRecord('<metadata><title>\n  Some title\n  </title></metadata>')
      const record = await getRecord()
      record.metadata.title.should.equal('Some title')
    })

    it('should return a repeated element as array', async () => {
      stubRecord('<header><setSpec>cs</setSpec><setSpec>math</setSpec></header>')
      const record = await getRecord()
      record.header.setSpec.should.eql(['cs', 'math'])
    })

    // fast-xml-parser 4.5.4 to 4.5.7 reject a document with more than 1000 entities
    it('should parse a page with thousands of entities', async () => {
      const records = Array.from({ length: 2000 }, (_, index) => recordXml(`a &amp; b &lt; ${index}`))
      stubResponse(true, 200, oaiXml(`<ListRecords>${records.join('')}</ListRecords>`))
      const identifiers = await listRecordIdentifiers({ metadataPrefix: 'oai_dc' })
      identifiers.should.have.length(2000)
      identifiers[1999].should.equal('a & b < 1999')
    })

    // other packages import the parser from this path
    it('should parse the same way when the parser is used directly', async () => {
      const parsed = await parseOaiPmhXml(oaiXml(`<GetRecord>${recordXml('id1')}</GetRecord>`))
      parsed.GetRecord.record.should.eql({ header: { identifier: 'id1' } })
    })
  })

  describe('errors in the response', () => {
    // callers compare these messages, so the wording matters
    it('should reject with the error text of the provider', async () => {
      stubResponse(true, 200, oaiXml('<error code="idDoesNotExist">No such id</error>'))
      await getRecord().should.be.rejectedWith(OaiPmhError, {
        message: 'OAI-PMH provider returned an error: No such id'
      })
    })

    it('should reject a response that is not OAI-PMH', async () => {
      stubResponse(true, 200, '<html><body>Maintenance</body></html>')
      await getRecord().should.be.rejectedWith(OaiPmhError, {
        message: 'Returned data does not conform to OAI-PMH'
      })
    })

    for (const status of [400, 404, 500, 502, 504]) {
      it(`should reject status code ${status}`, async () => {
        stubResponse(true, status, 'Some error page')
        await getRecord().should.be.rejectedWith(OaiPmhError, {
          message: `Unexpected status code ${status} (expected 200).`
        })
      })
    }

    // zbMATH answers an empty interval with status 400 and only the error code
    it('should reject status code 400 for noRecordsMatch with the error of the provider', async () => {
      stubResponse(true, 400, oaiXml('<error code="400">noRecordsMatch</error>'))
      await listRecordIdentifiers({ metadataPrefix: 'oai_dc' }).should.be.rejectedWith(OaiPmhError, {
        message: 'OAI-PMH provider returned an error: noRecordsMatch'
      })
    })

    // callers retry on the error code of a failed connection
    it('should reject with the error code of a failed connection', async () => {
      const connectionError = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })
      nock(host).get('/oai').query(true).replyWithError(connectionError)
      await getRecord().should.be.rejectedWith({ code: 'ECONNRESET' })
    })
  })

  describe('request()', () => {
    it('should send the verb and its arguments as query', async () => {
      const stub = stubResponse(
        { verb: 'GetRecord', identifier: 'id1', metadataPrefix: 'oai_dc' },
        200,
        oaiXml(`<GetRecord>${recordXml('id1')}</GetRecord>`)
      )
      await getRecord()
      stub.isDone().should.equal(true)
    })

    it('should send the given user agent', async () => {
      const stub = nock(host, { reqheaders: { 'user-agent': 'some-crawler/1.0' } })
        .get('/oai')
        .query(true)
        .reply(200, oaiXml('<Identify><repositoryName>Some repository</repositoryName></Identify>'))
      await new OaiPmh(baseUrl, { userAgent: 'some-crawler/1.0' }).identify()
      stub.isDone().should.equal(true)
    })

    it('should encode the resumption token like before', async () => {
      const stub = nock(host)
        .get('/oai?verb=ListRecords&resumptionToken=a%20b%2Fc%3D%3D%28d%29%2A%21%27')
        .reply(200, oaiXml(`<ListRecords>${recordXml('id1')}</ListRecords>`))
      await new OaiPmh(baseUrl).request({
        url: baseUrl,
        qs: { verb: 'ListRecords', resumptionToken: "a b/c==(d)*!'" }
      })
      stub.isDone().should.equal(true)
    })

    it('should leave out arguments without value', async () => {
      const stub = nock(host)
        .get('/oai?verb=ListMetadataFormats')
        .reply(200, oaiXml('<ListMetadataFormats><metadataFormat><metadataPrefix>oai_dc</metadataPrefix></metadataFormat></ListMetadataFormats>'))
      await new OaiPmh(baseUrl).listMetadataFormats()
      stub.isDone().should.equal(true)
    })

    it('should keep a query that is part of the base URL', async () => {
      const stub = nock(host)
        .get('/oai?key=secret&verb=Identify')
        .reply(200, oaiXml('<Identify><repositoryName>Some repository</repositoryName></Identify>'))
      await new OaiPmh(`${baseUrl}?key=secret`).identify()
      stub.isDone().should.equal(true)
    })

    it('should follow a redirect', async () => {
      nock(host).get('/oai').query(true).reply(301, '', { Location: 'https://new.example.org/oai?verb=Identify' })
      nock('https://new.example.org')
        .get('/oai?verb=Identify')
        .reply(200, oaiXml('<Identify><repositoryName>Some repository</repositoryName></Identify>'))
      const res = await new OaiPmh(baseUrl).identify()
      res.repositoryName.should.equal('Some repository')
    })

    it('should give up on a redirect loop', async () => {
      nock(host).get('/oai').query(true).reply(302, '', { Location: '/oai?verb=Identify' }).persist()
      await new OaiPmh(baseUrl).identify().should.be.rejectedWith({
        message: `More than 10 redirects, stopped at ${baseUrl}?verb=Identify`
      })
    })

    const retryAfterValues = [
      ['seconds', '0'],
      ['a date', 'Wed, 01 Jan 2020 00:00:00 GMT']
    ]
    for (const [name, retryAfter] of retryAfterValues) {
      it(`should retry after status code 503 with Retry-After in ${name}`, async () => {
        stubResponse(true, 503, 'Retry later', { 'Retry-After': retryAfter })
        stubResponse(true, 200, oaiXml('<Identify><repositoryName>Some repository</repositoryName></Identify>'))
        const res = await new OaiPmh(baseUrl, { retryMin: 0 }).identify()
        res.repositoryName.should.equal('Some repository')
      })
    }

    it('should reject status code 503 without Retry-After header', async () => {
      stubResponse(true, 503, 'Retry later')
      await new OaiPmh(baseUrl).identify().should.be.rejectedWith(OaiPmhError, {
        message: 'Status code 503 without Retry-After header.'
      })
    })

    it('should reject status code 503 when retries are switched off', async () => {
      stubResponse(true, 503, 'Retry later', { 'Retry-After': '0' })
      await new OaiPmh(baseUrl, { retry: false }).identify().should.be.rejectedWith(OaiPmhError, {
        message: 'Unexpected status code 503 (expected 200).'
      })
    })
  })

  describe('lists with resumption token', () => {
    it('should follow the resumption token until it is empty', async () => {
      stubResponse(
        { verb: 'ListRecords', metadataPrefix: 'oai_dc' },
        200,
        oaiXml(`<ListRecords>${recordXml('id1')}${recordXml('id2')}<resumptionToken cursor="0" completeListSize="5">token1</resumptionToken></ListRecords>`)
      )
      stubResponse(
        { verb: 'ListRecords', resumptionToken: 'token1' },
        200,
        oaiXml(`<ListRecords>${recordXml('id3')}${recordXml('id4')}<resumptionToken>token2</resumptionToken></ListRecords>`)
      )
      stubResponse(
        { verb: 'ListRecords', resumptionToken: 'token2' },
        200,
        oaiXml(`<ListRecords>${recordXml('id5')}<resumptionToken cursor="4" completeListSize="5"/></ListRecords>`)
      )
      const identifiers = await listRecordIdentifiers({ metadataPrefix: 'oai_dc' })
      identifiers.should.eql(['id1', 'id2', 'id3', 'id4', 'id5'])
    })

    it('should stop after a page without resumption token', async () => {
      stubResponse(true, 200, oaiXml(`<ListRecords>${recordXml('id1')}${recordXml('id2')}</ListRecords>`))
      const identifiers = await listRecordIdentifiers({ metadataPrefix: 'oai_dc' })
      identifiers.should.eql(['id1', 'id2'])
    })

    it('should yield the record of a page that holds only one', async () => {
      stubResponse(true, 200, oaiXml(`<ListRecords>${recordXml('id1')}</ListRecords>`))
      const identifiers = await listRecordIdentifiers({ metadataPrefix: 'oai_dc' })
      identifiers.should.eql(['id1'])
    })
  })
})
