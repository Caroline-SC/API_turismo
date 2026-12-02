export function linkImagemDrive(valor) {
  if (typeof valor !== 'string') return null;
  const id = /^(?:https:\/\/drive\.google\.com\/file\/d\/)?([\w-]{10,100})(?:\/view(?:\?[^#]*)?)?$/.exec(valor)?.[1];
  return id ? `https://lh3.googleusercontent.com/d/${id}` : null;
}

export function eLinkDeImagemDrive(valor) {
  return typeof valor === 'string' && /^https:\/\/lh3\.googleusercontent\.com\/d\/[\w-]{10,100}$/.test(valor);
}
