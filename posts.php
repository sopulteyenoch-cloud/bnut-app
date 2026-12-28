<?php
require_once "db.php";

if ($_SERVER["REQUEST_METHOD"] === "GET") {
    $chapter = trim($_GET["chapter"] ?? "ALL");
    if ($chapter !== "" && $chapter !== "ALL") {
        $stmt = $pdo->prepare("SELECT id, author_name, chapter, content, likes, created_at FROM posts WHERE chapter = ? OR chapter = 'ALL' ORDER BY id DESC");
        $stmt->execute([$chapter]);
    } else {
        $stmt = $pdo->query("SELECT id, author_name, chapter, content, likes, created_at FROM posts ORDER BY id DESC");
    }
    echo json_encode(["ok" => true, "posts" => $stmt->fetchAll()]);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $raw = json_decode(file_get_contents("php://input"), true);
    $author = trim($raw["author_name"] ?? "BNUT Member");
    $chapter = trim($raw["chapter"] ?? "ALL");
    $content = trim($raw["content"] ?? "");

    if ($content === "") {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "Post content is required"]);
        exit;
    }

    $stmt = $pdo->prepare("INSERT INTO posts (author_name, chapter, content) VALUES (?, ?, ?)");
    $stmt->execute([$author, $chapter, $content]);
    $newId = (int)$pdo->lastInsertId();

    echo json_encode([
        "ok" => true,
        "post" => [
            "id" => $newId,
            "author_name" => $author,
            "chapter" => $chapter,
            "content" => $content,
            "likes" => 0
        ]
    ]);
    exit;
}

http_response_code(405);
echo json_encode(["ok" => false, "error" => "Method not allowed"]);