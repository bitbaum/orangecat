/** A payment code as a picture: shared into a banking app on a phone, saved elsewhere. */

const PICTURE_SIZE = 928;
const FILE_NAME = 'payment-code.png';

async function pictureOf(svg: SVGSVGElement): Promise<Blob | null> {
  const source = new XMLSerializer().serializeToString(svg);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE_SIZE;
  canvas.height = PICTURE_SIZE;
  canvas.getContext('2d')?.drawImage(image, 0, 0, PICTURE_SIZE, PICTURE_SIZE);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

export async function shareCodeAsPicture(svg: SVGSVGElement | null): Promise<void> {
  const picture = svg && (await pictureOf(svg).catch(() => null));
  if (!picture) {
    return;
  }
  const file = new File([picture], FILE_NAME, { type: picture.type });
  if (navigator.canShare?.({ files: [file] })) {
    // Closing the share sheet rejects; that is an answer, not a failure.
    await navigator.share({ files: [file] }).catch(() => undefined);
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = FILE_NAME;
  link.click();
  URL.revokeObjectURL(link.href);
}
