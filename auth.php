<?php
require_once "db.php";

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    http_response_code(405);
    echo json_encode(["ok" => false, "error" => "Method not allowed"]);
    exit;
}

$raw = json_decode(file_get_contents("php://input"), true) ?: [];
$fullName = trim($raw["full_name"] ?? "");
$phone = preg_replace('/\s+/', '', trim($raw["phone"] ?? ""));
$chapter = strtoupper(trim($raw["chapter"] ?? "ALL"));

if ($fullName === "") {
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "Full name is required"]);
    exit;
}

if ($phone !== "") {
    $stmt = $pdo->prepare("
        INSERT INTO members (full_name, phone, chapter, role)
        VALUES (?, ?, ?, 'Member')
        ON DUPLICATE KEY UPDATE
            full_name = VALUES(full_name),
            chapter = VALUES(chapter),
            device_count = device_count + 1,
            last_seen = CURRENT_TIMESTAMP
    ");
    $stmt->execute([$fullName, $phone, $chapter]);
    $lookup = $pdo->prepare("SELECT id, full_name, phone, chapter, role, created_at, last_seen FROM members WHERE phone = ? LIMIT 1");
    $lookup->execute([$phone]);
    $member = $lookup->fetch();
} else {
    $stmt = $pdo->prepare("INSERT INTO members (full_name, phone, chapter, role) VALUES (?, '', ?, 'Member')");
    $stmt->execute([$fullName, $chapter]);
    $id = (int)$pdo->lastInsertId();
    $lookup = $pdo->prepare("SELECT id, full_name, phone, chapter, role, created_at, last_seen FROM members WHERE id = ? LIMIT 1");
    $lookup->execute([$id]);
    $member = $lookup->fetch();
}

echo json_encode(["ok" => true, "user" => $member]);