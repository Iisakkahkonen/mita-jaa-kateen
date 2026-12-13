// Entry point for the main page. Everything here runs in the browser only;
// nothing the user types is sent anywhere.
import './sw-register.js';
import { BASELINE_YEAR, calculate } from '../engine/index.js';

const form = document.getElementById('quick-form');
const result = document.getElementById('result');

function readInputs() {
  const data = new FormData(form);
  return {
    income: Number(data.get('income')) || 0,
    municipality: data.get('municipality') || null,
    drives: data.get('drives') === 'yes',
  };
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  result.hidden = false;
  try {
    const outcome = calculate(readInputs());
    result.textContent = JSON.stringify(outcome);
  } catch (error) {
    // The engine is not built yet: say so plainly instead of showing a number.
    const p = document.createElement('p');
    p.className = 'notice';
    p.textContent = `Laskentamoottori on vielä rakenteilla (vertailuvuosi ${BASELINE_YEAR}). Tuloksia ei näytetä ennen kuin ne on testattu.`;
    result.replaceChildren(p);
  }
});
