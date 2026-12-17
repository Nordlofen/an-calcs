"""Lokal lagring av namngivna fall för notebookvyer."""

from contextlib import contextmanager
import json
from pathlib import Path
import tempfile


_PROJECT_SECTIONS = {
    "an-calcs-grundplan-state": "grundplan_projects",
    "an-calcs-palfundament-state": "palfundament_projects",
}


@contextmanager
def _writing(path):
    # Lock the whole read-modify-replace operation, even across notebook kernels.
    lock = path.with_name(f".{path.name}.lock")
    try:
        lock.touch(exist_ok=False)
    except FileExistsError as exc:
        raise ValueError(f"Projektfilen är låst. Försök spara igen: {path.name}") from exc
    try:
        yield
    finally:
        lock.unlink(missing_ok=True)


def _storage_settings(key, state_file):
    key = _heading_text(str(key).strip(), "Key")
    if not key:
        raise ValueError("Key får inte vara tom.")
    argument = str(state_file).strip() if state_file is not None else ""
    if not argument:
        raise ValueError("Ange state_file för projektet.")
    if not Path(argument).suffix:
        argument += ".json"
    path = Path(argument).expanduser().resolve()
    if path.suffix.lower() != ".json":
        raise ValueError("State-filen måste sluta med .json.")
    return key, path, argument


def _heading_text(value, name, *, max_length=200):
    if not isinstance(value, str):
        raise ValueError(f"{name} måste vara en text.")
    if max_length is not None and len(value) > max_length:
        raise ValueError(f"{name} måste vara en text med högst {max_length} tecken.")
    return value


class ProjectStorage:
    """Vyn anger STATE_FILENAME, _STATE_FORMAT och implementerar _document och _publish."""

    _STATE_FILE = None

    def _init_storage(self, key, state_file):
        self._key = self._state_file = self._state_file_argument = None
        if state_file is not None and key is None:
            raise ValueError("Ange key när du använder state_file.")
        if key is not None:
            self._key, self._state_file, self._state_file_argument = _storage_settings(
                key, state_file if state_file is not None else self._STATE_FILE or self.STATE_FILENAME)

    @classmethod
    def configure_state_file(cls, state_file):
        """Välj defaultfil för efterföljande namngivna projekt, som i Panel.

        Relativa sökvägar avser kernelns arbetsmapp. None återställer standardfilen.
        """
        cls._STATE_FILE = state_file

    @property
    def key(self):
        """Nyckeln för det lokalt sparade projektet, eller None i portabelt läge."""
        return self._key

    @property
    def state_file(self):
        """Lokal JSON-fil för nyckelstyrd lagring. Sökvägen binds när vyn skapas."""
        return self._state_file

    def _read_state_file(self, path=None):
        path = path if path is not None else self._state_file
        try:
            state = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {"format": self._STATE_FORMAT, "version": 1, "projects": {}}
        except json.JSONDecodeError as exc:
            raise ValueError(f"State-filen innehåller ogiltig JSON: {path}") from exc
        if (not isinstance(state, dict) or not isinstance(state.get("format"), str)
                or state["format"] not in _PROJECT_SECTIONS or state.get("version") != 1
                or not isinstance(state.get("projects"), dict)
                or any(not isinstance(state.get(k, {}), dict) for k in _PROJECT_SECTIONS.values())):
            raise ValueError(f"{path.name} är inte en giltig projektfil för Grundplan eller "
                             "Pålfundament. Välj ett annat filnamn.")
        return state

    def _projects(self, state):
        # The original view keeps its v1 "projects" map, including in older clients.
        if state["format"] == self._STATE_FORMAT:
            return state["projects"]
        return state.setdefault(_PROJECT_SECTIONS[self._STATE_FORMAT], {})

    def _storage(self):
        if self._key is None:
            return None
        return {"key": self._key, "path": str(self._state_file), "name": self._state_file.name,
                "state_file": self._state_file_argument,
                "arguments": f"state_file={self._state_file_argument!r}, key={self._key!r}"}

    def _save_as(self, key, state_file, *, overwrite=False):
        if key is None:
            raise ValueError("Ange key för projektet.")
        key, path, argument = _storage_settings(key, state_file)
        path.parent.mkdir(parents=True, exist_ok=True)
        with _writing(path):
            state = self._read_state_file(path)
            projects = self._projects(state)
            if (key, path) != (self._key, self._state_file) and key in projects and not overwrite:
                return False
            projects[key] = self._document()
            self._write_json(path, state)
        # Only bind the new destination after a successful write.
        self._key, self._state_file, self._state_file_argument = key, path, argument
        self._publish()
        return True

    def _delete_saved_case(self, key, state_file, *, confirmed=False):
        if confirmed is not True:
            raise ValueError("Bekräfta att det sparade fallet ska tas bort.")
        if not isinstance(key, str):
            raise ValueError("Välj ett sparat fall att ta bort.")
        key, path, _ = _storage_settings(key, state_file)
        with _writing(path):
            state = self._read_state_file(path)
            projects = self._projects(state)
            if key not in projects:
                raise ValueError("Det sparade fallet finns inte längre i projektfilen.")
            del projects[key]
            self._write_json(path, state)
        detached = (key, path) == (self._key, self._state_file)
        if detached:
            # Keep the working document and its history; unbind only after a successful write.
            self._key = self._state_file = self._state_file_argument = None
            self._publish()
        return {"deleted_key": key, "keys": sorted(key for key in projects
                if isinstance(key, str) and key), "storage": self._storage(), "detached": detached}

    def _rename_saved_case(self, key, state_file, new_key):
        if not isinstance(key, str) or not isinstance(new_key, str):
            raise ValueError("Ange ett fallnamn som text.")
        key, path, _ = _storage_settings(key, state_file)
        new_key = _heading_text(new_key.strip(), "Fallnamn")
        if not new_key:
            raise ValueError("Fallnamnet får inte vara tomt.")
        changed = key != new_key
        with _writing(path):
            state = self._read_state_file(path)
            projects = self._projects(state)
            if key not in projects:
                raise ValueError("Det sparade fallet finns inte längre i projektfilen.")
            if changed and new_key in projects:
                raise ValueError(f"Det finns redan ett sparat fall med namnet ‘{new_key}’ i projektfilen.")
            if changed:
                # Rename the saved document, without replacing it with unsaved working edits.
                projects[new_key] = projects.pop(key)
                self._write_json(path, state)
        renamed_current = (key, path) == (self._key, self._state_file)
        if changed and renamed_current:
            self._key = new_key
            self._publish()
        return {"renamed_key": new_key, "changed": changed, "renamed_current": renamed_current,
                "keys": sorted(key for key in projects if isinstance(key, str) and key),
                "storage": self._storage()}

    def _save_choices(self):
        folder = Path.cwd().resolve()
        paths = set(folder.glob("*.json"))
        if self._state_file is not None:
            paths.add(self._state_file)
        choices = []
        for path in sorted(paths):
            try:
                if not path.is_file():
                    continue
                state = self._read_state_file(path)
            except (OSError, ValueError, UnicodeError):
                continue
            try:
                argument = str(path.relative_to(folder))
            except ValueError:
                argument = str(path)
            if path == self._state_file:
                argument = self._state_file_argument
            choices.append({"state_file": argument, "path": str(path), "name": path.name,
                            "keys": sorted(key for key in self._projects(state) if isinstance(key, str) and key)})
        return choices

    def spara(self, fil=None):
        """Spara till nyckelns lokala state-fil eller exportera till en angiven fil.

        Grundplan och Pålfundament kan dela en state-fil med separata fallnamn.
        En explicit fil är alltid portabel.
        """
        document = self._document()
        if fil is None:
            if self._key is None:
                raise ValueError(f"Ange en fil eller skapa {type(self).__name__} med key för lokal lagring.")
            path = self._state_file
            path.parent.mkdir(parents=True, exist_ok=True)
            with _writing(path):
                state = self._read_state_file()
                self._projects(state)[self._key] = document
                return self._write_json(path, state)
        path = Path(fil)
        with _writing(path):
            if path.is_file():
                try:
                    existing = json.loads(path.read_bytes())
                except (ValueError, UnicodeError):
                    existing = None
                if isinstance(existing, dict) and existing.get("format") in tuple(_PROJECT_SECTIONS):
                    raise ValueError("En export får inte ersätta en projektfil. Välj ett annat filnamn.")
            return self._write_json(path, document)

    @staticmethod
    def _write_json(path, document):
        data = json.dumps(document, ensure_ascii=False, indent=2, allow_nan=False)
        # An interrupted write must not destroy an existing project.
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w", encoding="utf-8", dir=path.parent, delete=False
            ) as stream:
                temporary = Path(stream.name)
                stream.write(data)
            temporary.replace(path)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
        return path
