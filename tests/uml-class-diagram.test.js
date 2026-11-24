const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('UML gallery includes the implemented domain classes and methods', () => {
  const root = path.join(__dirname, '../Smart_EMobility_UML_All_22_US/Smart_EMobility_UML');
  const sourcePath = path.join(root, 'puml/CD01_Domain_Class_Model.puml');
  assert.equal(fs.existsSync(sourcePath), true, 'PlantUML source must be present');
  const source = fs.readFileSync(sourcePath, 'utf8');
  for (const name of ['User', 'MobilityHub', 'Vehicle', 'Reservation', 'ChargingSession', 'Incident']) assert.match(source, new RegExp(`class ${name}\\b`));
  for (const method of ['updateProfile', 'filterServices', 'checkSuitability', 'confirm', 'cancel', 'expireIfUnclaimed', 'start', 'stop', 'interrupt', 'resolve']) assert.match(source, new RegExp(`\\+${method}\\(`));
  const gallery = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(gallery, /id="CD01"/);
  assert.match(gallery, /svg\/CD01_Domain_Class_Model\.svg/);
  for (const format of ['png', 'svg']) assert.equal(fs.existsSync(path.join(root, format, `CD01_Domain_Class_Model.${format}`)), true, `${format.toUpperCase()} render must be present`);
  const index = JSON.parse(fs.readFileSync(path.join(root, 'docs/diagram_index.json'), 'utf8'));
  assert.ok(index.some(diagram => diagram.id === 'CD01' && diagram.kind === 'class'));
});
