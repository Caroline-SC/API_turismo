import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

const pastaPadrao = '1jkKLo3rLfti76cJCuxiI_MzK654xigRA';
const idDrive = /^[A-Za-z0-9_-]{10,100}$/;
const urlDrive = /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,100})\/view$/;
const limiteUpload = 256 * 1024;
const limiteLeitura = 512 * 1024;
const erro = (status, message) => Object.assign(new Error(message), { status });

export function criarArmazenamentoAvatar({ requisitar = (...args) => fetch(...args), env = process.env } = {}) {
  const pasta = env.GOOGLE_DRIVE_FOLDER_ID || pastaPadrao;
  const client_id = env.GOOGLE_DRIVE_CLIENT_ID;
  const client_secret = env.GOOGLE_DRIVE_CLIENT_SECRET;
  const refresh_token = env.GOOGLE_DRIVE_REFRESH_TOKEN;
  const configurado = Boolean(client_id && client_secret && refresh_token && idDrive.test(pasta));
  let token = null, expira = 0, renovando = null;

  async function chamar(url, opcoes) {
    try { return await requisitar(url, { ...opcoes, signal: AbortSignal.timeout(12000) }); }
    catch { throw erro(503, 'Não foi possível acessar o Google Drive. Tente novamente.'); }
  }

  async function obterToken() {
    if (!configurado) throw erro(503, 'O envio de fotos ainda não está conectado ao Google Drive.');
    if (token && Date.now() < expira) return token;
    if (!renovando) {
      renovando = (async () => {
        const resposta = await chamar('https://oauth2.googleapis.com/token', {
          method: 'POST',
          body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: 'refresh_token' }),
        });
        const dados = await resposta.json().catch(() => ({}));
        if (!resposta.ok || !dados.access_token) {
          throw erro(503, 'A autorização do Google Drive precisa ser verificada.');
        }
        token = dados.access_token;
        expira = Date.now() + Math.max(0, (Number(dados.expires_in) || 0) - 60) * 1000;
        return token;
      })().finally(() => { renovando = null; });
    }
    return renovando;
  }

  async function salvar(foto) {
    if (!configurado) throw erro(503, 'O envio de fotos ainda não está conectado ao Google Drive.');
    if (typeof foto !== 'string' || foto.length > Math.ceil(limiteUpload / 3) * 4
      || foto.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(foto)) {
      throw erro(400, 'Selecione uma foto de perfil válida.');
    }
    const bytes = Buffer.from(foto, 'base64');
    if (bytes.length > limiteUpload || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) {
      throw erro(400, 'Selecione uma foto JPEG válida.');
    }
    let jpeg;
    try {
      jpeg = await sharp(bytes, { limitInputPixels: 4_000_000, failOn: 'error' })
        .autoOrient().resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 82 }).toBuffer();
    } catch { throw erro(400, 'Não foi possível ler essa foto. Escolha outra imagem.'); }

    const separador = 'citour-' + randomUUID();
    const metadados = JSON.stringify({ name: `perfil-${randomUUID()}.jpg`, parents: [pasta], mimeType: 'image/jpeg' });
    const body = Buffer.concat([
      Buffer.from(`--${separador}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadados}\r\n--${separador}\r\nContent-Type: image/jpeg\r\n\r\n`),
      jpeg, Buffer.from(`\r\n--${separador}--\r\n`),
    ]);
    const resposta = await chamar('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', {
      method: 'POST', headers: { Authorization: 'Bearer ' + await obterToken(), 'Content-Type': `multipart/related; boundary=${separador}` }, body,
    });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok || typeof dados.id !== 'string' || !idDrive.test(dados.id)) {
      throw erro(503, 'Não foi possível enviar a foto. Verifique o acesso da API à pasta do Drive.');
    }
    return `https://drive.google.com/file/d/${dados.id}/view`;
  }

  async function ler(link) {
    const id = typeof link === 'string' && urlDrive.exec(link)?.[1];
    if (!id) throw erro(404, 'Foto de perfil não encontrada.');
    const resposta = await chamar(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, {
      headers: { Authorization: 'Bearer ' + await obterToken() },
    });
    if (resposta.status === 404) throw erro(404, 'Foto de perfil não encontrada no Drive.');
    if (!resposta.ok || !resposta.headers.get('content-type')?.startsWith('image/jpeg') || !resposta.body) {
      await resposta.body?.cancel();
      throw erro(503, 'Não foi possível carregar a foto do Drive.');
    }
    let tamanho = 0;
    const partes = [];
    try {
      for await (const parte of resposta.body) {
        tamanho += parte.length;
        if (tamanho > limiteLeitura) throw new Error('Limite de leitura.');
        partes.push(parte);
      }
    } catch { throw erro(503, 'Não foi possível carregar a foto do Drive.'); }
    return Buffer.concat(partes);
  }

  return { configurado, salvar, ler };
}
