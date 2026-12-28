<?php
require_once "db.php";

header("Content-Type: application/json; charset=utf-8");

if ($_SERVER["REQUEST_METHOD"] === "GET") {
    $groupKey = trim($_GET["group_key"] ?? "official_union");
    if ($groupKey === "") {
        $groupKey = "official_union";
    }

    $stmt = $pdo->prepare(
        "SELECT id, group_key, sender_name, chapter, message_text, created_at
         FROM chat_messages
         WHERE group_key = ?
         ORDER BY id ASC
         LIMIT 200"
    );
    $stmt->execute([$groupKey]);
    echo json_encode(["ok" => true, "messages" => $stmt->fetchAll()]);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $raw = json_decode(file_get_contents("php://input"), true);
    if (!is_array($raw)) {
        $raw = $_POST;
    }

    $groupKey = trim($raw["group_key"] ?? "official_union");
    $senderName = trim($raw["sender_name"] ?? "BNUT Member");
    $chapter = trim($raw["chapter"] ?? "ALL");
    $messageText = trim($raw["message_text"] ?? "");

    if ($groupKey === "") {
        $groupKey = "official_union";
    }
    if ($senderName === "") {
        $senderName = "BNUT Member";
    }
    if ($chapter === "") {
        $chapter = "ALL";
    }
    if ($messageText === "") {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "Message text is required"]);
        exit;
    }

    $stmt = $pdo->prepare(
        "INSERT INTO chat_messages (group_key, sender_name, chapter, message_text)
         VALUES (?, ?, ?, ?)"
    );
    $stmt->execute([$groupKey, $senderName, $chapter, $messageText]);

    echo json_encode([
        "ok" => true,
        "id" => (int)$pdo->lastInsertId()
    ]);
    exit;
}

http_response_code(405);
echo json_encode(["ok" => false, "error" => "Method not allowed"]);