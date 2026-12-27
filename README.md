# beagle-core

This repository holds two packages:

- [`@standardbeagle/virtual-router`](virtual-router/README.md): adds routing inside a React component. Run it alone to keep the path in memory, or add a connector to follow a part of the host router's address.
- [`@standardbeagle/data-router`](data-router/README.md): moves through a data structure with XPath expressions in memory, without touching the browser address.

## Install

```bash
npm install @standardbeagle/virtual-router
```

## Example

```tsx
import { Link, PathProvider, Route, Routes, useParams } from '@standardbeagle/virtual-router';

const people = [
  { id: '1', name: 'Ada' },
  { id: '2', name: 'Grace' },
];

function PeopleList() {
  return (
    <ul>
      {people.map((person) => (
        <li key={person.id}>
          <Link to={`/people/${person.id}`}>{person.name}</Link>
        </li>
      ))}
    </ul>
  );
}

function PersonPage() {
  const { id } = useParams();
  const person = people.find((candidate) => candidate.id === id);
  return (
    <>
      <h2>{person ? person.name : 'Nobody here'}</h2>
      <Link to="/">All people</Link>
    </>
  );
}

export function PeoplePanel() {
  return (
    <PathProvider path="/">
      <Routes match="best">
        <Route path="/" element={<PeopleList />} />
        <Route path="/people/:id" element={<PersonPage />} />
      </Routes>
    </PathProvider>
  );
}
```

## Documentation

Full documentation is available at [https://dev.standardbeagle.com/beagle-core/](https://dev.standardbeagle.com/beagle-core/)

## License

MIT
