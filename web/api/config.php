<?php
// XAMPP MySQL configuration for HUTECH BusMate
return [
    'db_host' => getenv('BUSMATE_DB_HOST') ?: '127.0.0.1',
    'db_port' => getenv('BUSMATE_DB_PORT') ?: '3306',
    'db_name' => getenv('BUSMATE_DB_NAME') ?: 'hutech_busmate',
    'db_user' => getenv('BUSMATE_DB_USER') ?: 'root',
    'db_pass' => getenv('BUSMATE_DB_PASS') !== false ? getenv('BUSMATE_DB_PASS') : '',
];
