import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { assertSafeKey, type Storage, type UploadTarget } from "./types";

export interface S3Options {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}

/** Works with AWS S3, Cloudflare R2, Backblaze B2, MinIO, etc. The bucket should be private. */
export class S3Storage implements Storage {
  private client: S3Client;
  private bucket: string;

  constructor(opts: S3Options) {
    this.bucket = opts.bucket;
    this.client = new S3Client({
      region: opts.region,
      endpoint: opts.endpoint,
      forcePathStyle: opts.forcePathStyle,
      credentials: { accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey },
    });
  }

  async put(key: string, body: Buffer, contentType: string) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: assertSafeKey(key),
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async get(key: string) {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: assertSafeKey(key) }));
    if (!res.Body) throw new Error(`Empty object body for ${key}`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async size(key: string) {
    try {
      const res = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: assertSafeKey(key) }));
      return res.ContentLength ?? 0;
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404 || (err as Error).name === "NotFound") return null;
      throw err;
    }
  }

  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: assertSafeKey(key) }));
  }

  async getReadUrl(key: string, opts: { downloadName?: string; expiresInSec?: number } = {}) {
    const cmd = new GetObjectCommand({
      Bucket: this.bucket,
      Key: assertSafeKey(key),
      ResponseContentDisposition: opts.downloadName
        ? `attachment; filename="${opts.downloadName.replace(/[^\w.-]/g, "_")}"`
        : undefined,
    });
    // Sign as of the start of the current hour so the URL is stable between polls
    // (browser can cache the image); still valid for at least `expiresInSec`.
    const hour = 3600_000;
    const signingDate = new Date(Math.floor(Date.now() / hour) * hour);
    return getSignedUrl(this.client, cmd, { expiresIn: (opts.expiresInSec ?? 3600) + 3600, signingDate });
  }

  async getUploadTarget(key: string, contentType: string): Promise<UploadTarget> {
    const cmd = new PutObjectCommand({ Bucket: this.bucket, Key: assertSafeKey(key), ContentType: contentType });
    const url = await getSignedUrl(this.client, cmd, { expiresIn: 900 });
    return { url, method: "PUT", headers: { "Content-Type": contentType } };
  }
}
