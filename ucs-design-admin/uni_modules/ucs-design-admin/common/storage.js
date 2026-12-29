const httpUrl = value => /^https?:\/\/[^\s<>]+$/i.test(value || '');
export const isCloudFile = value => /^cloud:\/\/[^\s<>]+$/i.test(value || '');
export const isStorageFile = value => httpUrl(value) || isCloudFile(value);

// Persist file IDs, never temporary URLs. Limit each request for Tencent/Alipay storage.
export async function resolveFileUrls(files, storage) {
  const ids = [...new Set(files.filter(isCloudFile))];
  const urls = new Map(files.filter(httpUrl).map(url => [url, url]));
  for (let offset = 0; offset < ids.length; offset += 50) {
    const batch = ids.slice(offset, offset + 50);
    try {
      const result = await storage.getTempFileURL({ fileList: batch });
      for (const item of result.fileList || []) {
        if (batch.includes(item.fileID) && httpUrl(item.tempFileURL)) urls.set(item.fileID, item.tempFileURL);
      }
    } catch { /* A failed image batch must not prevent other records from rendering. */ }
  }
  return urls;
}

export async function resolveFileUrl(file, storage) {
  const url = (await resolveFileUrls([file], storage)).get(file);
  if (!url) throw new Error('文件访问地址获取失败，请重试');
  return url;
}

const imageTypes = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export const acceptedImageTypes = Object.keys(imageTypes);

export async function uploadImage(file, { storage, checkImage, onProgress = () => {}, directory }) {
	const ext = imageTypes[file?.type];
	if (!directory) throw new Error('缺少图片上传目录');
	if (!acceptedImageTypes.includes(file?.type)) throw new Error('请选择 JPG、PNG 或 WebP 图片');
	if (!file.size) throw new Error('请选择非空图片');
	await checkImage(file.path);
	const result = await storage.uploadFile({
		filePath: file.path,
		cloudPath: `${directory}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`,
		cloudPathAsRealPath: true,
		fileType: 'image',
		onUploadProgress: ({ loaded, total }) => onProgress(total ? Math.min(99, Math.round((loaded * 100) / total)) : 0)
	});
	if (!isStorageFile(result.fileID)) throw new Error('上传未返回有效的图片地址，请重试');
	const urls = await resolveFileUrls([result.fileID], storage);
	onProgress(100);
	return { fileID: result.fileID, previewUrl: urls.get(result.fileID) || '' };
}
