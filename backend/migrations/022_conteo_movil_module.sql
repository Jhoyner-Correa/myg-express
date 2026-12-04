-- ============================================================
-- Migración 022: Módulo Conteo Móvil (Escáner Barras/QR + PC en vivo)
-- ============================================================

CREATE TABLE IF NOT EXISTS `conteo_sesiones` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `codigo_sala` varchar(16) NOT NULL,
  `sede_id` int(10) unsigned NOT NULL,
  `usuario_id` int(10) unsigned NOT NULL,
  `nombre` varchar(160) NOT NULL,
  `lote_referencia` varchar(100) DEFAULT NULL,
  `modo_conteo` enum('acumular','unico') NOT NULL DEFAULT 'acumular',
  `estado` enum('abierta','cerrada') NOT NULL DEFAULT 'abierta',
  `closed_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_conteo_codigo_sala` (`codigo_sala`),
  KEY `idx_conteo_sede_estado` (`sede_id`, `estado`, `created_at`),
  KEY `fk_conteo_usuario` (`usuario_id`),
  CONSTRAINT `fk_conteo_sesion_sede` FOREIGN KEY (`sede_id`) REFERENCES `sedes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_conteo_sesion_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conteo_registros` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `sesion_id` int(10) unsigned NOT NULL,
  `sede_id` int(10) unsigned NOT NULL,
  `codigo` varchar(160) NOT NULL,
  `metodo` enum('BARRAS','QR_RESPALDO','MANUAL') NOT NULL DEFAULT 'BARRAS',
  `formato` varchar(40) NOT NULL DEFAULT 'BARCODE',
  `cantidad` int(10) unsigned NOT NULL DEFAULT 1,
  `lote` varchar(100) NOT NULL DEFAULT 'GENERAL',
  `operador` varchar(120) NOT NULL,
  `usuario_id` int(10) unsigned DEFAULT NULL,
  `escaneado_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_conteo_sesion_codigo_lote` (`sesion_id`, `codigo`, `lote`),
  KEY `idx_conteo_reg_sesion_updated` (`sesion_id`, `updated_at`),
  KEY `idx_conteo_reg_sede` (`sede_id`),
  CONSTRAINT `fk_conteo_reg_sesion` FOREIGN KEY (`sesion_id`) REFERENCES `conteo_sesiones` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_conteo_reg_sede` FOREIGN KEY (`sede_id`) REFERENCES `sedes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `permisos`
  (`codigo`, `modulo`, `accion`, `nombre`, `descripcion`, `estado`)
VALUES
  ('conteo.ver', 'CONTEO', 'VER', 'Consultar Conteo Móvil',
   'Consultar sesiones de conteo de paquetes y exportar reportes a Excel', 'ACTIVO'),
  ('conteo.gestionar', 'CONTEO', 'GESTIONAR', 'Gestionar Conteo Móvil',
   'Crear sesiones, escanear códigos de barras/QR desde móvil o PC y ajustar conteos', 'ACTIVO')
ON DUPLICATE KEY UPDATE
  `modulo` = VALUES(`modulo`),
  `accion` = VALUES(`accion`),
  `nombre` = VALUES(`nombre`),
  `descripcion` = VALUES(`descripcion`),
  `estado` = 'ACTIVO';

INSERT IGNORE INTO `rol_permisos` (`rol_id`, `permiso_id`)
SELECT role.id, permission.id
FROM `roles` role
INNER JOIN `permisos` permission
  ON permission.codigo IN ('conteo.ver', 'conteo.gestionar')
WHERE role.codigo IN (
  'SysAdmin', 'AdminEmpresa', 'GerenteEmpresa', 'SupervisorSede', 'EncargadoOficina'
);

UPDATE `usuario_preferencias_ui`
SET `modulos_sidebar` = JSON_ARRAY_APPEND(`modulos_sidebar`, '$', 'conteo.ver')
WHERE `modulos_sidebar` IS NOT NULL
  AND JSON_CONTAINS(`modulos_sidebar`, '"conteo.ver"') = 0;
