const GITHUB_PATH = 'ranking.json'; // ruta del archivo dentro del repo

function getResetSecretKey(props) {
  const store = props || PropertiesService.getScriptProperties();
  return String(store.getProperty('RESET_SECRET_KEY') || '').trim();
}

function doGet(e) {
  try {
    const { content: jugadores } = leerRankingDesdeGitHub();
    return jsonResponse({ ok: true, jugadores });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Servidor ocupado, probá de nuevo.' });
  }

  try {
    const body = parseBody(e);
    const props = PropertiesService.getScriptProperties();
    const resetSecretKey = getResetSecretKey(props);

    if (body && body.tipo === 'limpiar_ip') {
      if (!resetSecretKey || String(body.reset_key || '') !== resetSecretKey) {
        return jsonResponse({ ok: false, error: 'Clave inválida.' });
      }
      const ip = String(body.ip || '').trim();
      if (!ip) {
        return jsonResponse({ ok: false, error: 'Falta la IP a limpiar.' });
      }
      props.deleteProperty('IP_' + ip);
      return jsonResponse({ ok: true, limpiada: ip });
    }

    if (body && body.tipo === 'reset_ranking') {
      if (!resetSecretKey || String(body.reset_key || '') !== resetSecretKey) {
        return jsonResponse({ ok: false, error: 'Clave de reseteo inválida.' });
      }
      const { sha } = leerRankingDesdeGitHub();
      guardarRankingEnGitHub([], sha, 'chore(ranking): resetear ranking a vacio');
      return jsonResponse({ ok: true, reset: true });
    }

    const { content: jugadores, sha } = leerRankingDesdeGitHub();

    let actualizado;
    if (body && body.tipo === 'registro_clan') {
      actualizado = aplicarRegistroClan(jugadores, body);
    } else if (body && body.tipo === 'disolver_clan') {
      actualizado = aplicarDisolverClan(jugadores, body);
    } else {
      const nick = String((body && body.nick) || '').trim();
      const existente = nick
        ? jugadores.find(j => String(j.nick || '').toLowerCase() === nick.toLowerCase())
        : null;

      // Solo frenamos por IP si es un sobreviviente nuevo (no si ya existe y se actualiza)
      if (!existente) {
        const ip = String((body && body.ip) || '').trim();
        if (ip) {
          const claveIp = 'IP_' + ip;
          if (props.getProperty(claveIp)) {
            return jsonResponse({ ok: false, motivo: 'ip_duplicada' });
          }
          actualizado = aplicarRegistroSobreviviente(jugadores, body);
          if (actualizado.cambio) {
            props.setProperty(claveIp, nick || 'registrado');
          }
        } else {
          actualizado = aplicarRegistroSobreviviente(jugadores, body);
        }
      } else {
        actualizado = aplicarRegistroSobreviviente(jugadores, body);
      }
    }

    if (actualizado.cambio) {
      guardarRankingEnGitHub(actualizado.lista, sha, actualizado.mensajeCommit);
    }

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function parseBody(e) {
  if (!e || !e.postData || !e.postData.contents) return {};
  try {
    return JSON.parse(e.postData.contents);
  } catch (err) {
    return {};
  }
}

function aplicarRegistroSobreviviente(jugadores, body) {
  const nick = String((body && body.nick) || '').trim();
  if (!nick) return { cambio: false, lista: jugadores };

  const rol = String((body && body.rol) || 'Superviviente').trim();
  const discord = String((body && body.discord) || '').trim();
  const clan = String((body && body.clan) || '').trim();

  const existente = jugadores.find(j => String(j.nick || '').toLowerCase() === nick.toLowerCase());
  if (existente) {
    let cambio = false;
    if (rol && existente.rol !== rol) {
      existente.rol = rol;
      cambio = true;
    }
    if (discord && existente.discord !== discord) {
      existente.discord = discord;
      cambio = true;
    }
    if (clan && existente.clan !== clan) {
      existente.clan = clan;
      cambio = true;
    }
    return {
      cambio,
      lista: jugadores,
      mensajeCommit: 'chore(ranking): actualizar sobreviviente ' + nick
    };
  }

  jugadores.push({ nick, rol, discord, clan, kills: 0 });
  return {
    cambio: true,
    lista: jugadores,
    mensajeCommit: 'chore(ranking): registrar sobreviviente ' + nick
  };
}

function aplicarRegistroClan(jugadores, body) {
  const clan = String((body && body.clan) || '').trim();
  const integrantes = Array.isArray(body && body.integrantes) ? body.integrantes : [];
  if (!clan || integrantes.length === 0) return { cambio: false, lista: jugadores };

  let cambio = false;

  integrantes.forEach(nombre => {
    const nick = String(nombre || '').trim();
    if (!nick) return;

    const jugador = jugadores.find(j => String(j.nick || '').toLowerCase() === nick.toLowerCase());
    if (jugador) {
      if (jugador.clan !== clan) {
        jugador.clan = clan;
        cambio = true;
      }
    } else {
      jugadores.push({ nick, rol: 'Superviviente', discord: '', clan, kills: 0 });
      cambio = true;
    }
  });

  return {
    cambio,
    lista: jugadores,
    mensajeCommit: 'chore(ranking): registrar clan ' + clan
  };
}

function aplicarDisolverClan(jugadores, body) {
  const clan = String((body && body.clan) || '').trim().toLowerCase();
  const integrantes = Array.isArray(body && body.integrantes)
    ? body.integrantes.map(n => String(n || '').trim().toLowerCase()).filter(Boolean)
    : [];

  if (!clan && integrantes.length === 0) {
    return { cambio: false, lista: jugadores };
  }

  let cambio = false;

  jugadores.forEach(jugador => {
    const nickLower = String(jugador.nick || '').trim().toLowerCase();
    const clanLower = String(jugador.clan || '').trim().toLowerCase();

    const coincidePorClan = clan && clanLower === clan;
    const coincidePorIntegrante = integrantes.includes(nickLower) && (!clan || clanLower === clan);

    if ((coincidePorClan || coincidePorIntegrante) && jugador.clan) {
      jugador.clan = '';
      cambio = true;
    }
  });

  return {
    cambio,
    lista: jugadores,
    mensajeCommit: 'chore(ranking): disolver clan ' + (body.clan || '')
  };
}

// ---- GitHub ----

function githubHeaders() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  return {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
}

function githubUrl() {
  const props = PropertiesService.getScriptProperties();
  const owner = props.getProperty('GITHUB_OWNER');
  const repo = props.getProperty('GITHUB_REPO');
  return `https://api.github.com/repos/${owner}/${repo}/contents/${GITHUB_PATH}`;
}

function leerRankingDesdeGitHub() {
  const branch = PropertiesService.getScriptProperties().getProperty('GITHUB_BRANCH') || 'main';
  const res = UrlFetchApp.fetch(githubUrl() + '?ref=' + branch, {
    method: 'get',
    headers: githubHeaders(),
    muteHttpExceptions: true
  });

  if (res.getResponseCode() !== 200) {
    throw new Error('No se pudo leer ranking.json de GitHub: ' + res.getContentText());
  }

  const data = JSON.parse(res.getContentText());
  const bytes = Utilities.base64Decode(data.content.replace(/\n/g, ''));
  const texto = Utilities.newBlob(bytes).getDataAsString('UTF-8');
  const jugadores = texto.trim() ? JSON.parse(texto) : [];

  return { content: jugadores, sha: data.sha };
}

function guardarRankingEnGitHub(jugadores, sha, commitMessage) {
  const branch = PropertiesService.getScriptProperties().getProperty('GITHUB_BRANCH') || 'main';
  const json = JSON.stringify(jugadores, null, 2) + '\n';
  const contentBase64 = Utilities.base64Encode(json, Utilities.Charset.UTF_8);

  const res = UrlFetchApp.fetch(githubUrl(), {
    method: 'put',
    headers: githubHeaders(),
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({
      message: commitMessage || 'chore(ranking): actualizar desde registro web',
      content: contentBase64,
      sha: sha,
      branch: branch
    })
  });

  if (res.getResponseCode() !== 200 && res.getResponseCode() !== 201) {
    throw new Error('No se pudo guardar ranking.json en GitHub: ' + res.getContentText());
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
