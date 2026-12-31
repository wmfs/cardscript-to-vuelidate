/* eslint-env mocha */

const converter = require('./../lib')
const expect = require('chai').expect

const FORM = {
  type: 'AdaptiveCard',
  $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
  version: '1.0',
  body: [
    {
      id: 'numberBetween5And10',
      type: 'Input.Number',
      validation: {
        between: [5, 10]
      }
    },
    {
      id: 'numberMin10Max50',
      type: 'Input.Number',
      validation: {
        minimum: 10,
        maximum: 50
      }
    },
    {
      id: 'textMinLen5MaxLen50',
      type: 'Input.Text',
      validation: {
        minLength: 5,
        maxLength: 50
      }
    },
    {
      id: 'textRequired',
      type: 'Input.Text',
      validation: {
        required: true
      }
    },
    {
      id: 'textRequiredIf',
      type: 'Input.Text',
      validation: {
        requiredIf: 'data.pokemon = \'Psyduck\' || data.pokemon = \'Pikachu\''
      }
    },
    {
      id: 'textEmail',
      type: 'Input.Text',
      validation: {
        email: true
      }
    },
    {
      id: 'inputEmail',
      type: 'Input.Text',
      style: 'email'
    },
    {
      id: 'badList',
      type: 'List',
      validation: {
        required: true
      }
    },
    {
      id: 'list',
      type: 'List',
      selectionType: 'single',
      validation: {
        required: true
      }
    },
    {
      type: 'Container',
      bordered: true,
      items: [
        { id: 'searchName', type: 'Input.Text' },
        { type: 'ActionSet', actionStyle: 'buttons', actions: [{ type: 'Action.Execute', id: 'people', stateMachineName: 'a_1_0', input: { name: '$.searchName' }, ctxPaths: { results: 'rows' } }] },
        {
          id: 'peopleList',
          type: 'List',
          lookup: 'people',
          selectionType: 'single',
          validation: {
            required: true
          }
        }
      ]
    }
  ]
}

describe('Test the vuelidate converter', () => {
  it('convert a form using validations', () => {
    const vuelidate = converter(FORM)[0]

    // console.log(vuelidate)

    expect(vuelidate.numberBetween5And10.between.$validator).to.be.a('function')

    expect(vuelidate.numberMin10Max50.minValue.$validator).to.be.a('function')
    expect(vuelidate.numberMin10Max50.maxValue.$validator).to.be.a('function')

    expect(vuelidate.textMinLen5MaxLen50.minLength.$validator).to.be.a('function')
    expect(vuelidate.textMinLen5MaxLen50.maxLength.$validator).to.be.a('function')

    expect(vuelidate.textRequired.required.$validator).to.be.a('function')

    expect(vuelidate.textRequiredIf.requiredIf.$validator).to.be.a('function')

    expect(vuelidate.textEmail.email.$validator).to.be.a('function')
    expect(vuelidate.inputEmail.email.$validator).to.be.a('function')

    console.log('\n------\n', vuelidate)
    // expect(vuelidate.list.required).to.be.a('function')
    // A lookup's results list is validated like any other input (sc-35263)
    expect(vuelidate.peopleList.required.$validator).to.be.a('function')
  })
})

describe('Plugin element validation', () => {
  const KEY = Symbol.for('wmfs.cardscript.plugins')
  const card = element => ({ type: 'AdaptiveCard', body: [element] })

  before(() => {
    globalThis[KEY] = globalThis[KEY] || { elements: new Map(), version: 0 }
    globalThis[KEY].elements.set('Test.Widget', {
      type: 'Test.Widget',
      plugin: 'test',
      schema: {},
      builder: () => '',
      validation: element => ({
        rules: { [element.id]: { required: true }, [`${element.id}Extra`]: { postcode: true } },
        messages: { [element.id]: 'Pick one' }
      })
    })
  })
  after(() => globalThis[KEY].elements.delete('Test.Widget'))

  it('uses the plugin rules instead of the generic ones', () => {
    const [vuelidate, messages] = converter(card({ id: 'w', type: 'Test.Widget', validation: { minLength: 3 } }))
    expect(vuelidate.w.required.$validator).to.be.a('function')
    expect(vuelidate.w.minLength).to.eql(undefined)
    expect(vuelidate.wExtra.postcode.$validator).to.be.a('function')
    expect(messages.w).to.eql('Pick one')
  })
})

describe('Input.Text style and maxLength (sc-34883)', () => {
  const card = element => ({ type: 'AdaptiveCard', body: [element] })

  it('checks the format for style tel and email', () => {
    expect(converter(card({ id: 'p', type: 'Input.Text', style: 'tel' }))[0].p.telephoneNumber.$validator).to.be.a('function')
    expect(converter(card({ id: 'e', type: 'Input.Text', style: 'email' }))[0].e.email.$validator).to.be.a('function')
    expect(converter(card({ id: 't', type: 'Input.Text', style: 'text' }))[0].t).to.eql(undefined)
  })

  it('ignores style on several lines', () => {
    expect(converter(card({ id: 'e', type: 'Input.Text', style: 'email', isMultiline: true }))[0].e).to.eql(undefined)
  })

  it('checks maxLength, the character count limit', () => {
    const [vuelidate] = converter(card({ id: 'n', type: 'Input.Text', maxLength: 200 }))
    expect(vuelidate.n.maxLength.$params.max).to.eql(200)
  })

  it('lets validation.maxLength win over maxLength', () => {
    const [vuelidate] = converter(card({ id: 'n', type: 'Input.Text', maxLength: 200, validation: { maxLength: 50 } }))
    expect(vuelidate.n.maxLength.$params.max).to.eql(50)
  })
})

describe('Dates and times (sc-34894)', () => {
  const rulesFor = element => converter({ type: 'AdaptiveCard', body: [{ id: 'a', ...element }] })[0].a
  const now = new Date(2026, 11, 30, 14, 30)
  const run = (rule, value, answers = {}) => rule.$validator.call({ now }, value, answers)

  it('must be real, whether or not there are other rules', () => {
    for (const type of ['Input.Date', 'Input.DateTime', 'Input.Time']) {
      const { realDate, minimumDate, maximumDate } = rulesFor({ type })
      expect(run(realDate, null), type).to.eql(true)
      expect(run(realDate, 'soon').$valid, type).to.eql(false)
      expect([minimumDate, maximumDate], type).to.eql([undefined, undefined])
    }
    expect(Object.keys(rulesFor({ type: 'Input.Date', validation: { required: true } }))).to.eql(['required', 'realDate'])
  })

  it('says what is missing, for the message', () => {
    expect(run(rulesFor({ type: 'Input.Date' }).realDate, '31//2026')).to.eql({ $valid: false, rule: 'realDate', problem: 'missing', missing: ['month'] })
  })

  it('checks what was typed while there is no answer', () => {
    const { realDate } = rulesFor({ type: 'Input.Date', validation: { required: true } })
    expect(run(realDate, null, { a_$TYPED: '31/2/2026' }).problem).to.eql('real')
    expect(run(realDate, '2026-01-31', { a_$TYPED: '31/2/2026' })).to.eql(true)
  })

  it('checks min and max, and says which limit', () => {
    const { minimumDate, maximumDate } = rulesFor({ type: 'Input.DateTime', min: '$.from', max: '$NOW' })
    const from = '2026-12-30T10:00:00+00:00'
    expect(run(minimumDate, '30/12/2026 09:59', { from }).limit.from).to.eql('$.from')
    expect(run(minimumDate, '30/12/2026 10:00', { from })).to.eql(true)
    expect(run(maximumDate, '30/12/2026 14:30', { from })).to.eql(true)
    expect(run(maximumDate, '30/12/2026 14:31', { from }).limit.from).to.eql('$NOW')
  })

  it('works out the limit when it checks', () => {
    const { maximumDate } = rulesFor({ type: 'Input.Date', max: '$TODAY' })
    expect(maximumDate.$validator.call({ now }, '31/12/2026', {}).$valid).to.eql(false)
    expect(maximumDate.$validator.call({ now: new Date(2026, 11, 31) }, '31/12/2026', {})).to.eql(true)
  })
})

describe('Date range (sc-34894)', () => {
  const now = new Date(2026, 11, 30, 14, 30)
  const rulesFor = element => converter({ type: 'AdaptiveCard', body: [{ id: 'dates', type: 'Input.DateRange', startId: 'from', endId: 'to', ...element }] })[0]
  const run = (rule, answers) => rule.$validator.call({ now }, undefined, answers)

  it('has its rules under its own id', () => {
    const rules = rulesFor({ max: '$TODAY' })
    expect(Object.keys(rules)).to.eql(['dates'])
    expect(Object.keys(rules.dates)).to.eql(['dateRange'])
    expect(run(rules.dates.dateRange, { from: '2026-12-01', to: null })).to.eql(true)
    expect(run(rules.dates.dateRange, { from: '2026-12-02', to: '2026-12-01' })).to.eql({ $valid: false, rule: 'rangeOrder', end: 'end' })
    expect(run(rules.dates.dateRange, { from: '2026-12-31' }).rule).to.eql('maximumDate')
  })

  it('required means both dates', () => {
    const { required } = rulesFor({ validation: { required: true } }).dates
    expect(run(required, { from: '2026-12-01', to: null })).to.eql(false)
    expect(run(required, { from: null, to: '2026-12-01' })).to.eql(false)
    expect(run(required, { from: '2026-12-01', to: '2026-12-01' })).to.eql(true)
  })
})
