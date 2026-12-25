import { onScopeDispose, watch } from 'vue';

export const defaultTenantThemeColor = '#409EFF';
export const themePresetColors = [
	defaultTenantThemeColor,
	'#F53F3F', '#F77234', '#FF7D00', '#F7BA1E', '#FADC19', '#9FDB1D', '#00B42A', '#14C9C9', '#3491FA', '#165DFF', '#722ED1', '#D91AD9', '#F5319D'
];

const lightLevels = Array.from({ length: 9 }, (_, index) => index + 1);
const primary = '--el-color-primary';
const themeProperties = [
	primary, `${primary}-rgb`, ...lightLevels.map(level => `${primary}-light-${level}`), `${primary}-dark-2`
];
let activeOwner;
let activeColor;

export function normalizeTenantThemeColor(value) {
	return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toUpperCase() : '';
}

function rgb(hex) {
	return [1, 3, 5].map(offset => Number.parseInt(hex.slice(offset, offset + 2), 16));
}

function mix(channels, target, level) {
	const weight = level / 10;
	return '#' + channels.map((value, index) =>
		Math.round(target[index] * weight + value * (1 - weight)).toString(16).padStart(2, '0')
	).join('');
}

export function refreshTenantTheme() {
	if (typeof document === 'undefined') return;
	const root = document.documentElement;
	const color = activeColor;
	if (!color) {
		themeProperties.forEach(property => root.style.removeProperty(property));
		return;
	}

	// Theme Chalk mixes in tenths and rounds each RGB channel.
	const dark = root.classList.contains('dark');
	const channels = rgb(color);
	const lightTarget = rgb(dark ? '#141414' : '#ffffff');
	root.style.setProperty(primary, color);
	root.style.setProperty(`${primary}-rgb`, channels.join(', '));
	lightLevels.forEach(level => root.style.setProperty(`${primary}-light-${level}`, mix(channels, lightTarget, level)));
	root.style.setProperty(`${primary}-dark-2`, mix(channels, rgb(dark ? '#ffffff' : '#000000'), 2));
}

export function holdLoginTenantTheme(value) {
	const color = normalizeTenantThemeColor(value);
	if (!color) return;
	// Keep the login color until the authenticated header claims the theme.
	activeOwner = undefined;
	activeColor = color;
	refreshTenantTheme();
}

export function useTenantTheme(getColor) {
	const owner = Symbol();
	const release = () => {
		if (activeOwner !== owner) return;
		activeOwner = undefined;
		activeColor = undefined;
		refreshTenantTheme();
	};
	watch(getColor, color => {
		if (color === undefined) return release();
		activeOwner = owner;
		activeColor = normalizeTenantThemeColor(color);
		refreshTenantTheme();
	}, { immediate: true, flush: 'sync' });
	onScopeDispose(release);
}
