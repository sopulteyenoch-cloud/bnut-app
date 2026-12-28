<?php
require_once "db.php";

if ($_SERVER["REQUEST_METHOD"] === "GET") {
    $chapter = trim($_GET["chapter"] ?? "ALL");
    if ($chapter !== "" && $chapter !== "ALL") {
        $stmt = $pdo->prepare("SELECT * FROM market_items WHERE chapter = ? OR chapter = 'ALL' ORDER BY id DESC");
        $stmt->execute([$chapter]);
    } else {
        $stmt = $pdo->query("SELECT * FROM market_items ORDER BY id DESC");
    }
    echo json_encode(["ok" => true, "items" => $stmt->fetchAll()]);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $raw = json_decode(file_get_contents("php://input"), true);
    $seller = trim($raw["seller_name"] ?? "BNUT Member");
    $phone = trim($raw["phone"] ?? "");
    $linkUrl = trim($raw["link_url"] ?? "");
    $chapter = trim($raw["chapter"] ?? "ALL");
    $title = trim($raw["title"] ?? "");
    $price = floatval($raw["price_ghs"] ?? 0);
    $desc = trim($raw["description"] ?? "");
    $imageUrl = trim($raw["image_url"] ?? "");

    if ($title === "" || $price <= 0) {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "Item title and valid GH₵ price are required"]);
        exit;
    }

    if ($linkUrl !== "" && !preg_match('#^https?://#i', $linkUrl)) {
        $linkUrl = "";
    }

    try {
        $stmt = $pdo->prepare(
            "INSERT INTO market_items (seller_name, phone, link_url, chapter, title, price_ghs, description, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        );
        $stmt->execute([$seller, $phone, $linkUrl, $chapter, $title, $price, $desc, $imageUrl]);
    } catch (Throwable $e) {
        $stmt = $pdo->prepare(
            "INSERT INTO market_items (seller_name, phone, chapter, title, price_ghs, description, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)"
        );
        $stmt->execute([$seller, $phone, $chapter, $title, $price, $desc, $imageUrl]);
    }

    echo json_encode(["ok" => true, "id" => (int)$pdo->lastInsertId()]);
    exit;
}

http_response_code(405);
echo json_encode(["ok" => false, "error" => "Method not allowed"]);