import { resolveFileUrls } from './storage.js';
// Store permanent file IDs; resolve cloud:// IDs again when reading users.
export async function resolveUserAvatars(users, storage) {
	const urls = await resolveFileUrls(users.map(user => user.avatar), storage);
	return users.map((user) => ({
		...user,
		avatarPreview: urls.get(user.avatar) || ''
	}));
}
