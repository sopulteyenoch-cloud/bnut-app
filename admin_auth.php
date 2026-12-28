<?php
require_once "db.php";

$secure = (!empty($_SERVER["HTTPS"]) && $_SERVER["HTTPS"] !== "off");
session_set_cookie_params([
    "lifetime" => 0,
    "path" => "/",
    "secure" => $secure,
    "httponly" => true,
    "samesite" => "Lax",
]);
if (session_status() !== PHP_SESSION_ACTIVE) {
    session_start();
}

function require_admin_role(array $allowedRoles = ["super_admin", "moderator"]): array {
    $admin = $_SESSION["bnut_admin"] ?? null;
    if (!is_array($admin) || empty($admin["id"]) || !in_array($admin["role"] ?? "", $allowedRoles, true)) {
        http_response_code(401);
        echo json_encode(["ok" => false, "error" => "Admin authentication required"]);
        exit;
    }
    return $admin;
}

if (basename($_SERVER["SCRIPT_FILENAME"]) === "admin_auth.php") {
    $method = $_SERVER["REQUEST_METHOD"];
    if ($method === "GET") {
        $admin = $_SESSION["bnut_admin"] ?? null;
        echo json_encode(["ok" => true, "authenticated" => (bool)$admin, "admin" => $admin]);
        exit;
    }

    $raw = json_decode(file_get_contents("php://input"), true) ?: [];
    $action = $raw["action"] ?? "login";

    if ($method === "POST" && $action === "logout") {
        $_SESSION = [];
        session_destroy();
        echo json_encode(["ok" => true]);
        exit;
    }

    if ($method === "POST") {
        $username = trim($raw["username"] ?? "");
        $password = (string)($raw["password"] ?? "");
        if ($username === "" || $password === "") {
            http_response_code(400);
            echo json_encode(["ok" => false, "error" => "Username and password required"]);
            exit;
        }

        $stmt = $pdo->prepare("SELECT id, username, password_hash, role, active FROM admin_users WHERE username = ? LIMIT 1");
        $stmt->execute([$username]);
        $user = $stmt->fetch();

        if (!$user || (int)$user["active"] !== 1 || !password_verify($password, $user["password_hash"])) {
            http_response_code(403);
            echo json_encode(["ok" => false, "error" => "Invalid admin credentials"]);
            exit;
        }

        session_regenerate_id(true);
        $_SESSION["bnut_admin"] = [
            "id" => (int)$user["id"],
            "username" => $user["username"],
            "role" => $user["role"],
        ];
        echo json_encode(["ok" => true, "admin" => $_SESSION["bnut_admin"]]);
        exit;
    }

    http_response_code(405);
}