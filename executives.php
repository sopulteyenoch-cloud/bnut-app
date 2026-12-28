<?php
require_once "db.php";

if ($_SERVER["REQUEST_METHOD"] === "GET") {
    $chapter = strtoupper(trim($_GET["chapter"] ?? "ALL"));
    if ($chapter !== "" && $chapter !== "ALL") {
        $stmt = $pdo->prepare("SELECT id, full_name, role_title, chapter, phone, whatsapp, email, bio FROM executives WHERE status = 'approved' AND (chapter = ? OR chapter = 'ALL') ORDER BY id ASC");
        $stmt->execute([$chapter]);
    } else {
        $stmt = $pdo->query("SELECT id, full_name, role_title, chapter, phone, whatsapp, email, bio FROM executives WHERE status = 'approved' ORDER BY id ASC");
    }
    echo json_encode(["ok" => true, "executives" => $stmt->fetchAll()]);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $raw = json_decode(file_get_contents("php://input"), true) ?: [];
    $name = trim($raw["full_name"] ?? "");
    $role = trim($raw["role_title"] ?? "");
    $chapter = strtoupper(trim($raw["chapter"] ?? "ALL"));
    $phone = trim($raw["phone"] ?? "");
    $whatsapp = trim($raw["whatsapp"] ?? $phone);
    $email = trim($raw["email"] ?? "");
    $bio = trim($raw["bio"] ?? "");

    if ($name === "" || $role === "" || $phone === "") {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "Name, role, and phone are required"]);
        exit;
    }

    $stmt = $pdo->prepare("INSERT INTO executives (full_name, role_title, chapter, phone, whatsapp, email, bio, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')");
    $stmt->execute([$name, $role, $chapter, $phone, $whatsapp, $email, $bio]);
    echo json_encode(["ok" => true, "id" => (int)$pdo->lastInsertId(), "status" => "pending"]);
    exit;
}
http_response_code(405);