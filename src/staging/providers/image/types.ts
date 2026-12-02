export interface ImageEditRequest {
  /** JPEG bytes of the photo to edit. */
  image: Buffer;
  prompt: string;
  /** Source dimensions, so providers can pick the closest supported output shape. */
  width: number;
  height: number;
}

export interface ImageEditor {
  readonly name: string;
  /** Returns the edited image (any common format; the pipeline normalizes it). */
  edit(req: ImageEditRequest): Promise<Buffer>;
}
