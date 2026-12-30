import dayjs from 'dayjs';

function format(value, pattern) {
	if (value == null || value === '') return '';
	const date = dayjs(value);
	return date.isValid() ? date.format(pattern) : '';
}

export const formatDate = value => format(value, 'YYYY-MM-DD');
export const formatDateTime = value => format(value, 'YYYY-MM-DD HH:mm:ss');
