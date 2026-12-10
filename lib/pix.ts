function normalizeAscii(text: string, maxLen: number): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, maxLen)
}

function formatField(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0')
  return `${id}${len}${value}`
}

function crc16CCITT(payload: string): string {
  let crc = 0xffff
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff
      } else {
        crc = (crc << 1) & 0xffff
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function buildPixCopyPasteCode(params: {
  pixKey: string
  receiverName: string
  receiverCity: string
  amount: number
  txId?: string
}): string {
  const key = (params.pixKey || '').trim()
  const name = normalizeAscii(params.receiverName || 'PROSPERIS', 25) || 'PROSPERIS'
  const city = normalizeAscii(params.receiverCity || 'BRASIL', 15) || 'BRASIL'
  const txid = (params.txId || 'PROSPERIS')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 25) || 'PROSPERIS'

  const gui = formatField('00', 'br.gov.bcb.pix')
  const keyField = formatField('01', key)
  const merchantAccount = formatField('26', `${gui}${keyField}`)

  const amountStr = Number(params.amount || 0).toFixed(2)
  const amountField = Number(params.amount) > 0 ? formatField('54', amountStr) : ''

  const additionalData = formatField('62', formatField('05', txid))

  const rawPayload =
    formatField('00', '01') +
    merchantAccount +
    formatField('52', '0000') +
    formatField('53', '986') +
    amountField +
    formatField('58', 'BR') +
    formatField('59', name) +
    formatField('60', city) +
    additionalData +
    '6304'

  const checksum = crc16CCITT(rawPayload)
  return `${rawPayload}${checksum}`
}
