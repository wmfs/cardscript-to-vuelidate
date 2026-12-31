const jsonToVuelidate = require('@wmfs/json-to-vuelidate')
const { collections, dates } = require('@wmfs/cardscript-schema')
const dottie = require('dottie')

// Cardscript plugins (sc-34960), registered with registerPlugin from @wmfs/cardscript-schema
const PLUGINS = Symbol.for('wmfs.cardscript.plugins')
const pluginElement = type => globalThis[PLUGINS] && globalThis[PLUGINS].elements.get(type)

module.exports = function (cardscript) {
  const messages = {}
  const json = {}
  const dateRules = {}
  const ranges = []

  function parseElement (element, idx) {
    if (element.id) {
      json[element.id] = {}

      const plugin = pluginElement(element.type)
      if (plugin && plugin.validation) {
        addPluginRules(element, plugin)
      } else if (element.validation) {
        Object.entries(element.validation).forEach(([key, value]) => {
          switch (key) {
            case 'minLength':
              appendFn(json, element.id, 'minLength', value)
              break
            case 'maxLength':
              appendFn(json, element.id, 'maxLength', value)
              break
            case 'minimum':
              appendFn(json, element.id, 'minimum', value)
              break
            case 'maximum':
              appendFn(json, element.id, 'maximum', value)
              break
            case 'maximum.$':
              appendFn(json, element.id, 'maximum.$', value)
              break
            case 'required':
              appendFn(json, element.id, 'required', value)
              break
            case 'requiredIf':
              appendFn(json, element.id, 'requiredIf', value)
              break
            case 'email':
              appendFn(json, element.id, 'email', value)
              break
            case 'regex':
              appendFn(json, element.id, 'regex', value)
              break
            case 'postcode':
              appendFn(json, element.id, 'postcode', value)
              break
            case 'telephoneNumber':
              appendFn(json, element.id, 'telephoneNumber', value)
              break
            case 'between':
              appendFn(json, element.id, 'between', value)
              break
            case 'message':
              messages[element.id] = value
              break
          }
        })

        if (element.type === 'List' && !(element.selectionType === 'single' || element.selectionType === 'multi')) {
          delete json[element.id]
        }
      }

      // Input.Text style adds the format check (sc-34883). Not on several lines or the editor,
      // where style is ignored.
      if (element.type === 'Input.Text' && !element.editor && !element.isMultiline) {
        if (element.style === 'email') appendFn(json, element.id, 'email', true)
        if (element.style === 'tel') appendFn(json, element.id, 'telephoneNumber', true)
      }

      // maxLength on Input.Text: the character count's limit, so it's checked too (sc-34883).
      // validation.maxLength wins if both are set.
      if (element.type === 'Input.Text' && Number.isInteger(Number(element.maxLength)) && Number(element.maxLength) > 0 &&
        !(element.validation && element.validation.maxLength !== undefined)) {
        appendFn(json, element.id, 'maxLength', Number(element.maxLength))
      }

      if (element.type === 'Input.Number') {
        if (element.numberType === 'decimal') {
          json[element.id].decimal = true
        } else {
          json[element.id].integer = true
        }
      }

      if (element.type === 'Input.Signature' && element.allowNameInput) {
        json[element.id + 'Name'] = json[element.id]
      }

      if (dates.kindOf(element)) dateRules[element.id] = rulesForDate(element)
      if (element.type === 'Input.DateRange') ranges.push(element)

      if (json[element.id] && Object.keys(json[element.id]).length === 0) {
        delete json[element.id]
      }
    }

    for (const [type, path] of Object.entries(collections)) {
      if (element.type === type) {
        const dataSet = dottie.get(element, path)

        if (Array.isArray(dataSet)) {
          dataSet.forEach(parseElement)
        }
      }
    }
  }

  // A plugin works out its own rules, which can cover several data keys (sc-34960)
  function addPluginRules (element, plugin) {
    const { rules = {}, messages: pluginMessages = {} } = plugin.validation(element) || {}
    for (const [key, keyRules] of Object.entries(rules)) {
      json[key] = json[key] || {}
      for (const [rule, value] of Object.entries(keyRules)) appendFn(json, key, rule, value)
    }
    for (const [key, message] of Object.entries(pluginMessages)) {
      if (message !== undefined) messages[key] = message
    }
  }

  cardscript.body.forEach(parseElement)

  const rules = jsonToVuelidate(json)
  for (const [id, forDate] of Object.entries(dateRules)) rules[id] = { ...rules[id], ...forDate }
  for (const element of ranges) rules[element.id] = rulesForRange(element, rules[element.id])
  return [rules, messages]
}

// Input.Date, Input.DateTime and Input.Time (sc-34894): a real date or time, within min and max.
// The limits can be $TODAY, $NOW or another answer, so they're worked out each time (see "Dates and times" in
// cardscript-schema's README). The message can use what the rule found: it's in the rule's $response.
// The card's now, if the host gives it one, makes Vuelidate check again as time passes.
function rulesForDate (element) {
  const { id, type, min, max } = element
  const rule = name => ({
    $validator (value, answers) {
      // While what the user typed isn't a real date, there's no answer yet
      const answer = value || (answers && answers[dates.typedKey(id)])
      const wrong = dates.check(element, answer, answers, (this && this.now) || new Date())
      return wrong && wrong.rule === name ? { $valid: false, ...wrong } : true
    },
    $params: { type: name, inputType: type, min, max }
  })

  return {
    realDate: rule('realDate'),
    ...(min ? { minimumDate: rule('minimumDate') } : {}),
    ...(max ? { maximumDate: rule('maximumDate') } : {})
  }
}

// Input.DateRange (sc-34894): its rules are under its own id, so it has one error message, but its answers are in
// startId and endId. Required means both of them.
function rulesForRange (element, { required, requiredIf } = {}) {
  const { startId, endId, min, max, maxDays } = element
  const answered = answers => Boolean(answers && answers[startId] && answers[endId])
  const onBoth = rule => ({
    ...rule,
    $validator (value, answers, vm) {
      return rule.$validator.call(this, answered(answers) ? answers[startId] : null, answers, vm)
    }
  })

  return {
    ...(required ? { required: onBoth(required) } : {}),
    ...(requiredIf ? { requiredIf: onBoth(requiredIf) } : {}),
    dateRange: {
      $validator (value, answers) {
        const wrong = dates.checkRange(element, answers, (this && this.now) || new Date())
        return wrong ? { $valid: false, ...wrong } : true
      },
      $params: { type: 'dateRange', startId, endId, min, max, maxDays }
    }
  }
}

function appendFn (obj, id, type, value) {
  obj[id][type] = value
}
