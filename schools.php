<?php
require_once "db.php";
require_once "admin_auth.php";

if ($_SERVER["REQUEST_METHOD"] === "GET") {
    $stmt = $pdo->query("SELECT code, name, category, region FROM schools WHERE active = 1 ORDER BY category, name");
    echo json_encode(["ok" => true, "schools" => $stmt->fetchAll()]);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    require_admin_role(["super_admin"]);
    $raw = json_decode(file_get_contents("php://input"), true) ?: [];
    $code = strtoupper(trim($raw["code"] ?? ""));
    $name = trim($raw["name"] ?? "");
    $category = trim($raw["category"] ?? "University");
    $region = trim($raw["region"] ?? "Ghana");
    if ($code === "" || $name === "") {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "code and name required"]);
        exit;
    }
    $stmt = $pdo->prepare("INSERT INTO schools (code, name, category, region) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE name=VALUES(name), category=VALUES(category), region=VALUES(region), active=1");
    $stmt->execute([$code, $name, $category, $region]);
    echo json_encode(["ok" => true]);
    exit;
}
http_response_code(405);