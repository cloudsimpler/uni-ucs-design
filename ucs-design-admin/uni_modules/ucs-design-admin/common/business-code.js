export const codePlaceholder = '请输入编码，以字母开头，支持数字、下划线和短横线';
export const codePattern = /^[A-Z][A-Z0-9_-]{0,31}$/;
export const codeHint = '编码须为 1～32 位，以英文字母开头，仅支持字母、数字、下划线和短横线';
export const uppercaseCode = value => value.replace(/[a-z]/g, char => char.toUpperCase());
