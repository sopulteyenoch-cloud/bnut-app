<?php
require_once "db.php";

if ($_SERVER["REQUEST_METHOD"] === "GET") {
    $chapter = trim($_GET["chapter"] ?? "ALL");
    if ($chapter !== "" && $chapter !== "ALL") {
        $stmt = $pdo->prepare("SELECT id, author_name, chapter, caption, media_url, likes, created_at FROM reels WHERE chapter = ? OR chapter = 'ALL' ORDER BY id DESC");
        $stmt->execute([$chapter]);
    } else {
        $stmt = $pdo->query("SELECT id, author_name, chapter, caption, media_url, likes, created_at FROM reels ORDER BY id DESC");
    }
    echo json_encode(["ok" => true, "reels" => $stmt->fetchAll()]);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $raw = json_decode(file_get_contents("php://input"), true);
    $author = trim($raw["author_name"] ?? "BNUT Member");
    $chapter = trim($raw["chapter"] ?? "ALL");
    $caption = trim($raw["caption"] ?? "");
    $mediaUrl = trim($raw["media_url"] ?? "");

    if ($caption === "") {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "Reel caption is required"]);
        exit;
    }

    $stmt = $pdo->prepare("INSERT INTO reels (author_name, chapter, caption, media_url) VALUES (?, ?, ?, ?)");
    $stmt->execute([$author, $chapter, $caption, $mediaUrl]);
    $newId = (int)$pdo->lastInsertId();

    echo json_encode([
        "ok" => true,
        "reel" => [
            "id" => $newId,
            "author_name" => $author,
            "chapter" => $chapter,
            "caption" => $caption,
            "media_url" => $mediaUrl,
            "likes" => 0
        ]
    ]);
    exit;
}

http_response_code(405);
echo json_encode(["ok" => false, "error" => "Method not allowed"]);