<?php
ini_set("display_errors", "0");
header("Content-Type: application/json; charset=utf-8");

require_once "db.php";
require_once "admin_auth.php";

$admin = require_admin_role(["super_admin", "moderator"]);

if ($_SERVER["REQUEST_METHOD"] === "GET") {
    $counts = [
        "members" => 0,
        "posts" => 0,
        "reels" => 0,
        "market_items" => 0,
        "job_listings" => 0,
        "pending_executives" => 0,
        "approved_executives" => 0,
    ];

    try { $counts["posts"] = (int)$pdo->query("SELECT COUNT(*) FROM posts")->fetchColumn(); } catch (Throwable $e) {}
    try { $counts["reels"] = (int)$pdo->query("SELECT COUNT(*) FROM reels")->fetchColumn(); } catch (Throwable $e) {}
    try { $counts["market_items"] = (int)$pdo->query("SELECT COUNT(*) FROM market_items")->fetchColumn(); } catch (Throwable $e) {}
    try { $counts["job_listings"] = (int)$pdo->query("SELECT COUNT(*) FROM job_listings")->fetchColumn(); } catch (Throwable $e) {}
    try { $counts["pending_executives"] = (int)$pdo->query("SELECT COUNT(*) FROM executives WHERE status = 'pending'")->fetchColumn(); } catch (Throwable $e) {}
    try { $counts["approved_executives"] = (int)$pdo->query("SELECT COUNT(*) FROM executives WHERE status = 'approved'")->fetchColumn(); } catch (Throwable $e) {}

    $recentMembers = [];
    try {
        $counts["members"] = (int)$pdo->query("SELECT COUNT(*) FROM members")->fetchColumn();
        $recentMembers = $pdo->query("
            SELECT id, full_name, phone, chapter, role, last_seen
            FROM members
            ORDER BY last_seen DESC
            LIMIT 50
        ")->fetchAll();
    } catch (Throwable $e) {
        $counts["members"] = 0;
        $recentMembers = [];
    }

    $pending = [];
    try { $pending = $pdo->query("SELECT * FROM executives WHERE status = 'pending' ORDER BY id DESC")->fetchAll(); } catch (Throwable $e) {}

    $slides = [];
    try { $slides = $pdo->query("SELECT * FROM home_slides ORDER BY sort_order ASC, id DESC")->fetchAll(); } catch (Throwable $e) {}

    echo json_encode([
        "ok" => true,
        "admin" => $admin,
        "counts" => $counts,
        "pending_executives" => $pending,
        "slides" => $slides,
        "recent_members" => $recentMembers,
    ]);
    exit;
}

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $raw = json_decode(file_get_contents("php://input"), true) ?: [];
    $action = $raw["action"] ?? "";

    if ($action === "set_exec_status") {
        $id = (int)($raw["id"] ?? 0);
        $status = in_array($raw["status"] ?? "", ["approved", "suspended", "pending"], true) ? $raw["status"] : "pending";
        $stmt = $pdo->prepare("UPDATE executives SET status = ? WHERE id = ?");
        $stmt->execute([$status, $id]);
        echo json_encode(["ok" => true]);
        exit;
    }

    if ($action === "add_slide") {
        $stmt = $pdo->prepare("INSERT INTO home_slides (tag, title, body, image_url, sort_order, active) VALUES (?, ?, ?, ?, ?, 1)");
        $stmt->execute([
            trim($raw["tag"] ?? "BNUT News"),
            trim($raw["title"] ?? ""),
            trim($raw["body"] ?? ""),
            trim($raw["image_url"] ?? ""),
            (int)($raw["sort_order"] ?? 0),
        ]);
        echo json_encode(["ok" => true, "id" => (int)$pdo->lastInsertId()]);
        exit;
    }

    if ($action === "create_admin") {
        require_admin_role(["super_admin"]);
        $username = trim($raw["username"] ?? "");
        $password = (string)($raw["password"] ?? "");
        $role = in_array($raw["role"] ?? "", ["super_admin", "moderator"], true) ? $raw["role"] : "moderator";
        if ($username === "" || strlen($password) < 8) {
            http_response_code(400);
            echo json_encode(["ok" => false, "error" => "Username and 8+ char password required"]);
            exit;
        }
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = $pdo->prepare("INSERT INTO admin_users (username, password_hash, role, active) VALUES (?, ?, ?, 1)");
        $stmt->execute([$username, $hash, $role]);
        echo json_encode(["ok" => true]);
        exit;
    }

    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "Unknown action"]);
    exit;
}

http_response_code(405);