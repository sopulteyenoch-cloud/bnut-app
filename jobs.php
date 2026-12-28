<?php
require_once "db.php";

if ($_SERVER["REQUEST_METHOD"] === "GET") {
    $chapter = trim($_GET["chapter"] ?? "ALL");
    if ($chapter !== "" && $chapter !== "ALL") {
        $stmt = $pdo->prepare("SELECT * FROM job_listings WHERE chapter = ? OR chapter = 'ALL' ORDER BY id DESC");
        $stmt->execute([$chapter]);
    } else {
        $stmt = $pdo->query("SELECT * FROM job_listings ORDER BY id DESC");
    }
    echo json_encode(["ok" => true, "jobs" => $stmt->fetchAll()]);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $raw = json_decode(file_get_contents("php://input"), true);
    $postedBy = trim($raw["posted_by"] ?? "BNUT Member");
    $chapter = trim($raw["chapter"] ?? "ALL");
    $title = trim($raw["title"] ?? "");
    $category = trim($raw["category"] ?? "NSS / Internship");
    $locationInfo = trim($raw["location_info"] ?? "Ghana");
    $phone = trim($raw["phone"] ?? "");
    $applyUrl = trim($raw["apply_url"] ?? "");
    $details = trim($raw["details"] ?? "");

    if ($title === "" || $details === "") {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "Role title and details are required"]);
        exit;
    }

    if ($applyUrl !== "" && !preg_match('#^https?://#i', $applyUrl)) {
        $applyUrl = "";
    }

    try {
        $stmt = $pdo->prepare(
            "INSERT INTO job_listings (posted_by, chapter, title, category, location_info, phone, apply_url, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        );
        $stmt->execute([$postedBy, $chapter, $title, $category, $locationInfo, $phone, $applyUrl, $details]);
    } catch (Throwable $e) {
        $stmt = $pdo->prepare(
            "INSERT INTO job_listings (posted_by, chapter, title, category, location_info, details) VALUES (?, ?, ?, ?, ?, ?)"
        );
        $stmt->execute([$postedBy, $chapter, $title, $category, $locationInfo, $details]);
    }

    echo json_encode(["ok" => true, "id" => (int)$pdo->lastInsertId()]);
    exit;
}

http_response_code(405);
echo json_encode(["ok" => false, "error" => "Method not allowed"]);