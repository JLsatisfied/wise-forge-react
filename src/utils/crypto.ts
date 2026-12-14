import forge from 'node-forge'
import { authApi } from '@/api/auth'
import { strings } from '@/i18n/copy'

let cachedPublicKey = ''
let loadingKey: Promise<string> | null = null

/** 拉取并缓存后端 RSA 公钥（登录 / 修改密码的敏感字段要求 RSA-OAEP 加密） */
export function loadPublicKey(): Promise<string> {
  if (cachedPublicKey) return Promise.resolve(cachedPublicKey)
  if (loadingKey) return loadingKey

  loadingKey = authApi
    .publicKey()
    .then(({ data }) => {
      if (data.code !== 0 || !data.key) {
        throw new Error(data.msg || strings().publicKeyFailed)
      }
      cachedPublicKey = data.key
      return cachedPublicKey
    })
    .finally(() => {
      loadingKey = null
    })

  return loadingKey
}

export function rsaEncrypt(value: string, publicKeyPem: string): string {
  const { pki, util } = forge
  const publicKey = pki.publicKeyFromPem(publicKeyPem)
  const encrypted = publicKey.encrypt(util.encodeUtf8(value), 'RSA-OAEP')
  return util.encode64(encrypted)
}

export async function encryptField(value: string): Promise<string> {
  const publicKey = await loadPublicKey()
  return rsaEncrypt(value, publicKey)
}
