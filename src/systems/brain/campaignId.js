/** #451: trusted LOCAL campaign IDs. Generated only from CSPRNG bytes.
 *
 * Format: 'bbc1-' + 32 lowercase hex characters (128 bits), 37 chars total.
 * It matches the existing [A-Za-z0-9._-]{1,128} campaign grammar. The reserved
 * prefix means any ID starting with 'bbc1-' must have exactly this shape, so a
 * malformed or forged generated-looking ID is refused.
 * A generated ID is a local partition label, NOT authentication or server authority.
 */
export const CAMPAIGN_ID_PREFIX='bbc1-';
const GENERATED_ID_RE=/^bbc1-([0-9a-f]{32})$/;

/** Strict validator: exact prefix, lowercase hex only, no all-zero entropy. */
export function isGeneratedCampaignId(v){
 const m=typeof v==='string'?GENERATED_ID_RE.exec(v):null;
 return m!==null&&!/^0+$/.test(m[1]);
}

/** Fail-closed: throws if no CSPRNG is available or the RNG yields all zeros.
 * Never falls back to Math.random or Date-derived values.
 */
export function generateCampaignId({cryptoRef=globalThis.crypto}={}){
 if(typeof cryptoRef?.getRandomValues!=='function')throw Error('campaign-id-csprng-unavailable');
 const bytes=new Uint8Array(16);
 cryptoRef.getRandomValues(bytes);
 if(bytes.every(b=>b===0))throw Error('campaign-id-entropy-invalid');
 const id=CAMPAIGN_ID_PREFIX+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 if(!isGeneratedCampaignId(id))throw Error('campaign-id-invalid');
 return id;
}
