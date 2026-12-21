const jsonToVuelidate = require('@wmfs/json-to-vuelidate')
const { collections } = require('@wmfs/cardscript-schema')
const dottie = require('dottie')

// Cardscript plugins (sc-34960), registered with registerPlugin from @wmfs/cardscript-schema
const PLUGINS = Symbol.for('wmfs.cardscript.plugins')
const pluginElement = type => globalThis[PLUGINS] && globalThis[PLUGINS].elements.get(type)

const apiLookupPath = []

module.exports = function (cardscript) {
  const messages = {}
  const json = {}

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

      // if (element.type === 'Input.Date') {
      //   const { min, max } = element
      //   if (min) appendFn(json, element.id, 'minimumDate', min === '$TODAY' ? new Date() : min)
      //   if (max) appendFn(json, element.id, 'maximumDate', max === '$TODAY' ? new Date() : max)
      // }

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

      if (element.type === 'Input.ApiLookup' && element.resultsCard) {
        apiLookupPath.push(element.id)
        json[element.id].params = {}
        element.resultsCard.body.forEach(parseElement)
        apiLookupPath.pop()
      }

      if (element.type === 'Input.Signature' && element.allowNameInput) {
        json[element.id + 'Name'] = json[element.id]
      }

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
      if (apiLookupPath.length === 0) json[key] = json[key] || {}
      for (const [rule, value] of Object.entries(keyRules)) appendFn(json, key, rule, value)
    }
    for (const [key, message] of Object.entries(pluginMessages)) {
      if (message !== undefined) messages[key] = message
    }
  }

  cardscript.body.forEach(parseElement)
  return [jsonToVuelidate(json), messages]
}

function appendFn (obj, id, type, value) {
  if (apiLookupPath.length === 0) {
    obj[id][type] = value
  } else {
    const apiLookupId = apiLookupPath[apiLookupPath.length - 1]
    if (!obj[apiLookupId].params[id]) obj[apiLookupId].params[id] = {}
    obj[apiLookupId].params[id][type] = value
  }
}
