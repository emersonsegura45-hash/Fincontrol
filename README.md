# Fincontrol

Control de finanzas personales y de negocio: ingresos, gastos, flujo de caja e inversiones
(por ejemplo, lotes de productos comprados en Temu, AliExpress, Amazon o Shein para revender).

## Qué hace

- **Movimientos** de cuatro tipos: ingreso, gasto, inversión y retorno de inversión, con fecha, categoría y descripción.
- **Saldo en caja** y totales de ingresos, gastos, lo invertido y lo que ha vuelto.
- **Flujo de caja por mes**: ingresos, gastos, inversiones, retornos, flujo neto y saldo al cierre.
- **Gastos por categoría**, de todos los meses o de uno.
- **Inversiones**: cada inversión agrupa lo que metiste y lo que ha vuelto, con resultado, ROI, % recuperado,
  días transcurridos y estado (en curso, recuperada, o con más de 30 días sin recuperarse).
- **Respaldo**: descarga e importa los datos en JSON. Los datos se guardan en el navegador (localStorage).

## Uso

No necesita instalar nada. Sirve la carpeta con cualquier servidor estático y abre `index.html`:

```sh
npm start          # o: python3 -m http.server
```

## Pruebas

```sh
npm test           # node --test, sin dependencias
```

La lógica está en `src/finanzas.js` (sin DOM, probada en `test/`) y la interfaz en `src/app.js`.
La moneda se cambia con la constante `MONEDA` de `src/app.js` (por defecto USD).
