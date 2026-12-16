const chunk = 1024 * 1024;
const limit = 10 * chunk;

export async function guardedFileDownload(read: (offset: number, etag?: string) => Promise<Response>): Promise<Blob> {
    const parts: ArrayBuffer[]=[];
    let offset=0, expected=0, tag:string|undefined;
    do {
        const response=await read(offset,tag);
        if (!response.ok) throw new Error('No se pudo abrir el adjunto o ya no está disponible.');
        const size=Number(response.headers.get('X-Kolium-Artifact-Size'));
        const etag=response.headers.get('ETag');
        if (!Number.isSafeInteger(size)||size<1||size>limit||!etag||!/^"[a-f0-9-]{1,90}"$/i.test(etag)
            || (tag && (tag!==etag||size!==expected))) throw new Error('El archivo cambió durante la descarga.');
        expected=size;tag=etag;
        const bytes=await response.arrayBuffer();
        if (bytes.byteLength!==Math.min(chunk,expected-offset)) throw new Error('La descarga quedó incompleta.');
        parts.push(bytes);
        offset+=bytes.byteLength;
    } while(offset<expected);
    return new Blob(parts,{type:'application/octet-stream'});
}
