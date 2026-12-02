const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;

const extension = path.resolve(__dirname, '../../tools/google-vids-bridge/extension');
const png = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, ...Array(24).fill(0)]).toString('base64')}`;

test('native Fashion preparation uploads exactly three ingredients without clicking Generate', async () => {
  let uploadCount = 0, generateClicks = 0;
  class FakeEvent {constructor(type) {this.type = type;}}
  class FakeMouseEvent extends FakeEvent {}
  class FakeInput {
    constructor() {this.type = 'file'; this.accept = 'image/png,image/jpeg'; this.files = [];}
    getClientRects() {return [1];}
    getAttribute(name) {return name === 'aria-label' ? 'Ingredients' : null;}
    dispatchEvent(event) {if (event.type === 'change') void context.fetch('https://docs.google.com/upload/temporaryblob/videos', {method: 'PUT'}); return true;}
  }
  class FakeTextarea {
    constructor() {this._value = ''; this.tagName = 'TEXTAREA';}
    get value() {return this._value;}
    set value(value) {this._value = value;}
    getClientRects() {return [1];}
    getAttribute(name) {return name === 'aria-label' ? 'Describe your video' : null;}
    focus() {}
    dispatchEvent() {return true;}
  }
  class FakeXHR {open() {} send() {} addEventListener() {}}
  const textarea = new FakeTextarea();
  const input = new FakeInput();
  const controls = [
    {textContent: 'Create', disabled: false, getClientRects: () => [1], getAttribute: name => name === 'role' ? 'tab' : name === 'aria-selected' ? 'true' : null, scrollIntoView() {}, dispatchEvent() {return true;}},
    {textContent: 'Generation settings: Portrait, 8 seconds', disabled: false, getClientRects: () => [1], getAttribute: name => name === 'aria-label' ? 'Generation settings: Portrait, 8 seconds' : null, scrollIntoView() {}, dispatchEvent() {return true;}},
    {textContent: 'Ingredients', disabled: false, getClientRects: () => [1], getAttribute: () => null, scrollIntoView() {}, dispatchEvent() {return true;}},
    {textContent: 'Generate', disabled: false, getClientRects: () => [1], getAttribute: name => name === 'aria-disabled' ? 'false' : null, scrollIntoView() {}, dispatchEvent(event) {if (event.type === 'click') generateClicks++; return true;}},
  ];
  class FakeDataTransfer {constructor() {this.files = []; this.items = {add: file => {this.files.push(file);}};}}
  const context = vm.createContext({
    console, URL, Request, Response, Blob, File, Uint8Array, TextEncoder, TextDecoder, crypto, AbortSignal,
    setTimeout, clearTimeout, Event: FakeEvent, MouseEvent: FakeMouseEvent, HTMLInputElement: FakeInput, HTMLTextAreaElement: FakeTextarea,
    XMLHttpRequest: FakeXHR, DataTransfer: FakeDataTransfer, atob, location: {origin: 'https://docs.google.com', pathname: '/videos/d/fixture/edit', href: 'https://docs.google.com/videos/d/fixture/edit'},
    getComputedStyle: () => ({visibility: 'visible'}),
    document: {
      querySelectorAll: selector => selector === 'input[type="file"]' ? [input] : selector.includes('textarea') ? [textarea] : selector.startsWith('button') ? controls : selector === 'input' ? [input] : [],
      createElement: () => ({}),
      execCommand: () => true,
    },
  });
  context.window = context;
  context.fetch = async (url, init = {}) => {
    if (String(url).includes('/upload/temporaryblob/videos') && init.method === 'PUT') {
      uploadCount++;
      return new Response(JSON.stringify([`uploaded-image-handle-${uploadCount}-xxxxxxxx`]));
    }
    throw new Error('Unexpected network request');
  };
  vm.runInContext(fs.readFileSync(path.join(extension, 'protocol.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(extension, 'create-ui.js'), 'utf8'), context);
  const result = await context.__affVidsCreateUIV1.run('prepare-create', {images: [png, png, png], prompt: 'Keep Lina and the product consistent.'});
  assert.equal(result.ok, true);
  assert.equal(result.state.prepared, true);
  assert.equal(uploadCount, 3);
  assert.equal(generateClicks, 0);
  assert.equal(textarea.value, 'Keep Lina and the product consistent.');
});
