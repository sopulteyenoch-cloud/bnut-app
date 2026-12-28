<?php
require_once "db.php";

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    http_response_code(405);
    echo json_encode(["ok" => false, "error" => "Method not allowed"]);
    exit;
}

if (!isset($_FILES["media"]) || $_FILES["media"]["error"] !== UPLOAD_ERR_OK) {
    $errCode = $_FILES["media"]["error"] ?? -1;
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "No valid file uploaded (error code: " . $errCode . ")"]);
    exit;
}

$file = $_FILES["media"];
$origName = basename($file["name"] ?? "upload");
$ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));

// Allowed extensions for Marketplace photos and Reel videos/photos
$allowedExts = ["jpg", "jpeg", "png", "webp", "gif", "mp4", "webm", "mov", "m4v", "3gp"];
if ($ext === "" || !in_array($ext, $allowedExts, true)) {
    // Fallback extension if camera/recorder sends a blob without a clear extension
    $mime = mime_content_type($file["tmp_name"]) ?: ($file["type"] ?? "");
    $mimeMap = [
        "image/jpeg" => "jpg",
        "image/png"  => "png",
        "image/webp" => "webp",
        "image/gif"  => "gif",
        "video/mp4"  => "mp4",
        "video/webm" => "webm",
        "video/quicktime" => "mov",
        "video/3gpp" => "3gp"
    ];
    if (isset($mimeMap[$mime])) {
        $ext = $mimeMap[$mime];
    } else {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "Unsupported file type"]);
        exit;
    }
}

// Max 25 MB (adjust if needed; note PHP upload_max_filesize / post_max_size also apply on host)
$maxBytes = 25 * 1024 * 1024;
if (($file["size"] ?? 0) <= 0 || $file["size"] > $maxBytes) {
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "File is empty or exceeds 25MB limit"]);
    exit;
}

$uploadDir = __DIR__ . "/uploads";
if (!is_dir($uploadDir)) {
    if (!mkdir($uploadDir, 0755, true) && !is_dir($uploadDir)) {
        http_response_code(500);
        echo json_encode(["ok" => false, "error" => "Failed to create uploads folder"]);
        exit;
    }
}

$uniqueName = "bnut_" . date("Ymd_His") . "_" . bin2hex(random_bytes(6)) . "." . $ext;
$destPath = $uploadDir . "/" . $uniqueName;

if (!move_uploaded_file($file["tmp_name"], $destPath)) {
    http_response_code(500);
    echo json_encode(["ok" => false, "error" => "Failed to save uploaded file on server"]);
    exit;
}

// Build public URL pointing to /bnut-api/uploads/<filename>
$scheme = (!empty($_SERVER["HTTPS"]) && $_SERVER["HTTPS"] !== "off") ? "https" : "http";
$host = $_SERVER["HTTP_HOST"] ?? "enochdigitalsolutions.infinityfree.io";
$scriptDir = rtrim(str_replace("\\", "/", dirname($_SERVER["SCRIPT_NAME"] ?? "/bnut-api/upload.php")), "/");
$publicUrl = $scheme . "://" . $host . $scriptDir . "/uploads/" . $uniqueName;

echo json_encode([
    "ok" => true,
    "url" => $publicUrl,
    "filename" => $uniqueName
]);