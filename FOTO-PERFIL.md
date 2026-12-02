# Foto de perfil e Google Drive

A API salva a foto como JPEG na pasta **Imagens do banco** e guarda apenas o link no campo `avatarUrl` do usuário no MongoDB. O app recupera a foto pela sessão da própria conta. A API não altera o compartilhamento da pasta ou dos arquivos.

Para habilitar o envio, ative a API do Google Drive no projeto Google Cloud e configure no `.env` do backend as credenciais de um cliente OAuth e o refresh token de uma conta autorizada a criar e ler arquivos na pasta:

```dotenv
GOOGLE_DRIVE_CLIENT_ID=
GOOGLE_DRIVE_CLIENT_SECRET=
GOOGLE_DRIVE_REFRESH_TOKEN=
# Opcional; por padrão usa a pasta Imagens do banco.
GOOGLE_DRIVE_FOLDER_ID=1jkKLo3rLfti76cJCuxiI_MzK654xigRA
```

O aplicativo OAuth precisa estar autorizado a trabalhar com a pasta destino. O escopo `drive.file` funciona quando a pasta foi criada ou autorizada para esse aplicativo. Reinicie o backend após configurar as variáveis. Mantenha as credenciais só no backend.

Referências: [Configuração do OAuth no servidor](https://developers.google.com/identity/protocols/oauth2/web-server) e [escopos do Google Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).
