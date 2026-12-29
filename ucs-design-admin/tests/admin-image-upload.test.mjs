import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const read = file => readFileSync(new URL('../uni_modules/ucs-design-admin/' + file, import.meta.url), 'utf8')
const { uploadImage } = await import('data:text/javascript;base64,' + Buffer.from(read('common/storage.js')).toString('base64'))
const file = { type: 'image/png', size: 123, path: 'blob:example' }

test('单图上传按用途分目录，永久标识与预览分离', async () => {
  for (const directory of ['app-icons', 'menu-icons', 'user-avatar']) {
    const progress = []
    const fileID = 'cloud://example/test.png'
    const previewUrl = 'https://example.test/preview'
    const storage = {
      async uploadFile(options) {
        assert.equal(options.cloudPath.split('/')[0], directory)
        assert.match(options.cloudPath, /\.png$/)
        assert.equal(options.filePath, file.path)
        options.onUploadProgress({ loaded: 1, total: 2 })
        return { fileID }
      },
      async getTempFileURL({ fileList }) {
        assert.deepEqual(fileList, [fileID])
        return { fileList: [{ fileID, tempFileURL: previewUrl }] }
      }
    }
    const result = await uploadImage(file, { directory, storage, checkImage: src => assert.equal(src, file.path), onProgress: p => progress.push(p) })
    assert.deepEqual(result, { fileID, previewUrl })
    assert.deepEqual(progress, [50, 100])
  }
})

test('拒绝无效图片和无效永久地址', async () => {
  const options = { directory: 'app-icons', checkImage() {}, storage: { uploadFile: async () => ({ fileID: 'blob:temp' }) } }
  await assert.rejects(uploadImage({ ...file, type: 'text/plain' }, options), /请选择/)
  await assert.rejects(uploadImage({ ...file, size: 0 }, options), /非空/)
  await assert.rejects(uploadImage(file, options), /有效的图片地址/)
})

test('社区头像受编辑权限保护，保存失败保留原数据，成功后同步列表和详情', async () => {
  const source = read('pages/system/user/user-manager.vue')
  const code = source.slice(source.indexOf('async function saveCustomerAvatar'), source.indexOf('const confirmInitialPassword'))
  const row = { _id: 'test', avatar: 'old' }
  let calls = 0, fail = true, detail
  const ctx = {
    props: { customer: true }, editingId: { value: row._id }, canWrite: { value: false },
    editorVisible: { value: true }, readOnly: { value: false }, disposed: false,
    users: { value: [row] }, original: { value: { ...row } }, form: { value: {} },
    detailRef: { value: { updateAvatar(uid, avatar) { detail = avatar } } },
    uniCloud: { getCurrentUserInfo: () => ({ uid: 'admin' }) }, ElMessage: { success() {} }, message: e => e.message,
    async call(method, params) {
      calls++
      assert.equal(method, 'updateUser')
      assert.deepEqual({ ...params }, { uid: 'test', avatar: 'cloud://new' })
      if (fail) throw Error('failed')
    }
  }
  const save = vm.runInNewContext(code + '\nsaveCustomerAvatar', ctx)
  const image = { fileID: 'cloud://new', previewUrl: 'https://example.test/new' }
  await assert.rejects(save(image), /无法修改/)
  ctx.canWrite.value = true
  ctx.readOnly.value = true
  await assert.rejects(save(image), /无法修改/)
  assert.equal(calls, 0)
  ctx.readOnly.value = false
  await assert.rejects(save(image), /保存失败/)
  assert.equal(row.avatar, 'old')
  assert.equal(ctx.original.value.avatar, 'old')
  fail = false
  await save(image)
  assert.equal(row.avatar, image.fileID)
  assert.equal(detail.avatarPreview, image.previewUrl)
  assert.equal(ctx.original.value.avatar, image.fileID)
})

test('公共组件等待保存成功后才替换原图，失败后可重试', async () => {
  const source = read('components/ucs-admin-image-upload/ucs-admin-image-upload.vue')
  const code = source.slice(source.indexOf('async function upload('), source.indexOf('function clearFiles'))
  const events = []
  const old = { file: 'cloud://old', url: 'https://example.test/old' }
  const result = { fileID: 'cloud://new', previewUrl: 'https://example.test/new' }
  const ctx = {
    modelRevision: 1, disposed: false, progress: {}, uploading: {}, preview: { value: old },
    uniCloud: {}, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    localPreview: '', releasePreview() {}, emit: (...args) => events.push(args),
    props: { directory: 'user-avatar', beforeCommit: async () => { throw Error('保存失败') } },
    uploadImage: async () => result
  }
  const upload = vm.runInNewContext(code + '\nupload', ctx)
  await assert.rejects(upload({ file }), /保存失败/)
  assert.equal(ctx.preview.value, old)
  assert.deepEqual(events, [['uploading-change', true], ['uploading-change', false]])
  ctx.props.beforeCommit = async image => {
    assert.equal(image, result)
    assert.equal(ctx.preview.value, old)
    assert.equal(ctx.uploading.value, true)
  }
  await upload({ file })
  assert.equal(ctx.preview.value.url, result.previewUrl)
  assert.deepEqual(events.slice(-2), [['update:modelValue', result.fileID], ['uploading-change', false]])
})
