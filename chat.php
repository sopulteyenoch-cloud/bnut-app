<?php
require_once "db.php";

if ($_SERVER["REQUEST_METHOD"] === "GET") {
    $groupKey = trim($_GET["group_key"] ?? "official_union");
    $stmt = $pdo->prepare("SELECT id, group_key, sender_name, chapter, message_text, created_at FROM chat_messages WHERE group_key = ? ORDER BY id ASC LIMIT 200");
    $stmt->execute([$groupKey]);
    echo json_encode(["ok" => true, "messages" => $stmt->fetchAll()]);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $raw = json_decode(file_get_contents("php://input"), true);
    $groupKey = trim($raw["group_key"] ?? "official_union");
    $sender = trim($raw["sender_name"] ?? "BNUT Member");
    $chapter = trim($raw["chapter"] ?? "ALL");
    $text = trim($raw["message_text"] ?? "");

    if ($text === "") {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "Message text is required"]);
        exit;
    }

    $stmt = $pdo->prepare("INSERT INTO chat_messages (group_key, sender_name, chapter, message_text) VALUES (?, ?, ?, ?)");
    $stmt->execute([$groupKey, $sender, $chapter, $text]);
    $newId = (int)$pdo->lastInsertId();

    echo json_encode([
        "ok" => true,
        "message" => [
            "id" => $newId,
            "group_key" => $groupKey,
            "sender_name" => $sender,
            "chapter" => $chapter,
            "message_text" => $text
        ]
    ]);
    exit;
}

http_response_code(405);
echo json_encode(["ok" => false, "error" => "Method not allowed"]);