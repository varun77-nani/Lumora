import { v2 as cloudinary } from "cloudinary";
import { extname } from "node:path";
import { stringify } from "node:querystring";
import { config } from "../config/env.js";
import { AppError } from "../utils/AppError.js";

if (config.LUMORA_CLOUDINARY_URL) {
  const credentials = new URL(config.LUMORA_CLOUDINARY_URL);
 cloudinary.config({
  cloud_name: credentials.hostname,
  api_key: decodeURIComponent(credentials.username),
  api_secret: decodeURIComponent(credentials.password),
  secure: true,
});
}

export async function uploadPrivateAsset(
  buffer: Buffer,
  publicId: string,
  folder: string,
  overwrite = false,
): Promise<{ publicId: string; url: string }> {
  if (!config.LUMORA_CLOUDINARY_URL) {
    throw new AppError(503, "Private document storage is not configured");
  }
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicId,
        resource_type: "raw",
        type: "authenticated",
        overwrite,
        use_filename: false,
      },
     (error, result) => {
  if (error) {
    console.error("[Cloudinary Upload Error]", {
      message: error.message,
      name: error.name,
      http_code: error.http_code,
    });

    reject(new AppError(502, "Document storage upload failed"));
  } else if (!result) {
          reject(new AppError(502, "Document storage returned no upload result"));
        } else {
          resolve({ publicId: result.public_id, url: result.secure_url });
        }
      },
    );
    stream.end(buffer);
  });
}

export function privateDownloadUrl(publicId: string, fileName: string): string {
  if (!config.LUMORA_CLOUDINARY_URL) {
    throw new AppError(503, "Private document storage is not configured");
  }
  const format = extname(fileName).slice(1).toLowerCase();
  if (format !== "pdf" && format !== "docx") {
    throw new AppError(422, "Private document filename must end in .pdf or .docx");
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const params = cloudinary.utils.sign_request({
    timestamp,
    public_id: publicId,
    format,
    type: "authenticated",
    attachment: true,
    target_filename: fileName,
    expires_at: timestamp + 600,
  });
  const downloadEndpoint = cloudinary.utils.api_url("download", {
    resource_type: "raw",
  });

  return `${downloadEndpoint}?${stringify(params)}`;
}

export async function deletePrivateAsset(publicId: string): Promise<void> {
  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: "raw",
    type: "authenticated",
  });
  if (result.result !== "ok" && result.result !== "not found") {
    throw new AppError(502, "Document storage cleanup failed");
  }
}
