"""Exercise the previous mock handler and assertions without binding a socket."""
from pathlib import Path
import io
root=Path.cwd()
assert (root/'tests/test_mock_modem_api.py').is_file(), "Run from workspace root"
import runpy, unittest, http.client, socket, urllib.error
from unittest.mock import patch
m=runpy.run_path("tests/test_mock_modem_api.py")
cls=m['MockApiTests']
class Memory:
 def __init__(self,line):self.src=io.BytesIO(line);self.out=io.BytesIO()
 def sendall(self,b):self.out.write(b)
 def makefile(self,*a):return self.src
def request(url,timeout):
 path=(url if isinstance(url,str) else url.full_url).split("offline")[-1]
 method="GET" if isinstance(url,str) else url.get_method()
 c=Memory(f"{method} {path} HTTP/1.0\r\n\r\n".encode())
 m['mock_modem_api'].Handler(c,('synthetic',0),None)
 c.src=io.BytesIO(c.out.getvalue())
 response=http.client.HTTPResponse(c);response.begin()
 if response.status>=400:raise urllib.error.HTTPError(path,response.status,'synthetic',response.headers,response)
 return response
cls.base='memory://offline'
cls.setUpClass=classmethod(lambda cls:None)
cls.tearDownClass=classmethod(lambda cls:None)
cls.get_json.__globals__['urlopen']=request
with patch.object(socket,'socket',side_effect=AssertionError):
 result=unittest.TextTestRunner().run(unittest.defaultTestLoader.loadTestsFromTestCase(cls))
assert result.wasSuccessful() and result.testsRun==4
