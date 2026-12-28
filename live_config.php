<?php
require_once "db.php";

header("Content-Type: application/json; charset=utf-8");

if ($_SERVER["REQUEST_METHOD"] === "GET") {
    $stmt = $pdo->prepare("SELECT setting_value FROM app_settings WHERE setting_key = 'live_room_url' LIMIT 1");
    $stmt->execute();
    $url = (string)($stmt->fetchColumn() ?: "");
    echo json_encode(["ok" => true, "live_room_url" => $url]);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $raw = json_decode(file_get_contents("php://input"), true);
    if (!is_array($raw)) {
        $raw = $_POST;
    }

    $adminKey = trim((string)($raw["admin_key"] ?? ($_SERVER["HTTP_X_BNUT_ADMIN_KEY"] ?? "")));
    if (!defined("BNUT_ADMIN_KEY") || $adminKey === "" || !hash_equals(BNUT_ADMIN_KEY, $adminKey)) {
        http_response_code(403);
        echo json_encode(["ok" => false, "error" => "Invalid admin key"]);
        exit;
    }

    $url = trim((string)($raw["live_room_url"] ?? ""));
    if ($url !== "") {
        $parts = parse_url($url);
        $scheme = strtolower($parts["scheme"] ?? "");
        if (!in_array($scheme, ["https", "http"], true) || empty($parts["host"])) {
            http_response_code(400);
            echo json_encode(["ok" => false, "error" => "Enter a valid http(s) URL"]);
            exit;
        }
    }

    $stmt = $pdo->prepare(
        "INSERT INTO app_settings (setting_key, setting_value)
         VALUES ('live_room_url', ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)"
    );
    $stmt->execute([$url]);

    echo json_encode(["ok" => true, "live_room_url" => $url]);
    exit;
}

http_response_code(405);
echo json_encode(["ok" => false, "error" => "Method not allowed"]);