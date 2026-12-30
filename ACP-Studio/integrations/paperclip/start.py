"""Launch a project with the optional external driver. Local acp.py has no driver dependency."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
import acp
from integrations.paperclip.driver import Driver
if __name__=='__main__':acp.main(Driver)
