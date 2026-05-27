import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

type StorageConfig = {
  bucket: string;
  client: S3Client;
};

let storageConfig: StorageConfig | null = null;
let bucketReady: Promise<void> | null = null;

function envBool(value: string | undefined): boolean {
  return value === "1" || value === "true" || value === "TRUE";
}

function getConfig(): StorageConfig {
  if (storageConfig) {
    return storageConfig;
  }

  const bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  const region = process.env.S3_REGION ?? "us-east-1";

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error("S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are required.");
  }

  storageConfig = {
    bucket,
    client: new S3Client({
      endpoint: process.env.S3_ENDPOINT,
      region,
      forcePathStyle: envBool(process.env.S3_FORCE_PATH_STYLE),
      credentials: {
        accessKeyId,
        secretAccessKey
      }
    })
  };

  return storageConfig;
}

async function ensureBucket(): Promise<void> {
  const { bucket, client } = getConfig();

  if (!bucketReady) {
    bucketReady = client
      .send(new HeadBucketCommand({ Bucket: bucket }))
      .catch(async () => {
        await client.send(new CreateBucketCommand({ Bucket: bucket }));
      })
      .then(() => undefined);
  }

  return bucketReady;
}

export async function createUploadUrl(
  objectKey: string,
  mimeType: string
): Promise<string> {
  const { bucket, client } = getConfig();
  await ensureBucket();
  return getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: mimeType
    }),
    { expiresIn: 15 * 60 }
  );
}

export async function createDownloadUrl(objectKey: string): Promise<string> {
  const { bucket, client } = getConfig();
  await ensureBucket();
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucket,
      Key: objectKey
    }),
    { expiresIn: 60 * 60 }
  );
}
