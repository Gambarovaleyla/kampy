import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { setImmediate } from 'node:timers/promises';
import * as jsx from 'react/jsx-runtime';
import ts from 'typescript';
import * as validation from '../../src/mobile/validation.ts';

// Exercise the actual screen's fields and actions with the network and native controls replaced.
const source = readFileSync(new URL('../../src/mobile/ForgotPasswordScreen.tsx', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
} }).outputText;
const state = [];
let cursor = 0;
class ApiError extends Error {
  constructor(code) { super(code); this.code = code; this.status = 422; }
}
let expired = true;
let signedIn = false;
const api = {
  async forgotPassword(address) { assert.equal(address, 'user@example.org'); },
  async verifyResetCode(address, code) {
    assert.equal(address, 'user@example.org');
    if (code !== '123456') throw new ApiError('incorrect_code');
  },
  async resetPassword(address, code, password) {
    assert.deepEqual([address, code, password], ['user@example.org', '123456', 'new-one']);
    if (expired) throw new ApiError('expired_code');
    return { id: '7' };
  },
};
const modules = {
  'react/jsx-runtime': jsx,
  react: {
    useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = initial;
      return [state[i], value => { state[i] = value; }];
    },
    useRef: () => ({ current: null }),
  },
  'react-native': { View: 'View', Text: 'Text', Keyboard: { dismiss() {} }, StyleSheet: { create: styles => styles } },
  './theme': { colors: {}, type: {}, spacing: { lg: 16 } },
  './validation': validation,
  './api': { api, ApiError, errorMessage: e => e.message, retryDelay: () => null },
  './components': new Proxy({ useCountdown: () => ({ left: 0, restart() {} }) }, { get: (target, name) => target[name] ?? name }),
};
const exports = {};
runInNewContext(js, { exports, require: name => modules[name] });
function render() {
  cursor = 0;
  const screen = exports.ForgotPasswordScreen({
    initialEmail: ' User@example.org ', onAuthenticated: user => { signedIn = user.id === '7'; }, onBack() {},
  });
  const nodes = [];
  function visit(element) {
    if (Array.isArray(element)) return element.forEach(visit);
    if (!element?.props) return;
    nodes.push(element);
    visit(element.props.children);
  }
  visit(screen);
  const fields = nodes.filter(node => node.type === 'TextField').map(node => node.props);
  const get = type => nodes.find(node => node.type === type)?.props;
  return { fields, code: get('CodeInput'), button: get('Button'), back: screen.props.onBack };
}
async function submit() {
  const { button } = render();
  assert.ok(!button.disabled);
  button.onPress();
  await setImmediate();
}
assert.equal(render().fields.length, 1);
assert.equal(render().code, undefined);
await submit();
assert.equal(render().fields.length, 0);
assert.equal(render().button.disabled, true);
render().code.onChange('000000');
await submit();
assert.equal(render().fields.length, 0);
assert.equal(render().code.value, '');
for (const action of ['back', 'expired', 'success']) {
  render().code.onChange('123456');
  await submit();
  const { fields, code, back } = render();
  assert.equal(code, undefined);
  assert.equal(fields.length, 2);
  assert.ok(fields.every(field => field.password && field.value === ''));
  fields[0].onChangeText('new-one');
  assert.equal(render().button.disabled, true);
  fields[1].onChangeText('new-one');
  if (action === 'back') back();
  else {
    expired = action === 'expired';
    await submit();
  }
  if (action !== 'success') {
    assert.equal(signedIn, false);
    assert.equal(render().code.value, '');
    assert.equal(render().fields.length, 0);
  }
}
assert.equal(signedIn, true);
console.log('Password screen step checks passed.');
